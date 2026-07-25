using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Mrms.Application.Abstractions;
using Mrms.Domain.Auditing;
using Mrms.Domain.Common;

namespace Mrms.Infrastructure.Persistence;

/// <summary>
/// Stamps audit columns + increments the optimistic-locking version, converts hard deletes of soft-deletable
/// entities into soft deletes, and writes an append-only <see cref="AuditLog"/> row per material change (SRS §18).
/// </summary>
public sealed class AuditSaveChangesInterceptor : SaveChangesInterceptor
{
    private static readonly HashSet<string> SensitiveProps = new(StringComparer.Ordinal)
    {
        nameof(Domain.Identity.User.PasswordHash),
        nameof(Domain.Identity.RefreshToken.TokenHash),
    };

    // Entity types that must not themselves generate audit rows (append-only / noise / recursion).
    private static readonly HashSet<string> NonAuditedEntities = new(StringComparer.Ordinal)
    {
        nameof(AuditLog), nameof(ActivityLog), nameof(Domain.Identity.RefreshToken),
    };

    private readonly ICurrentUser _current;
    private readonly IClock _clock;

    public AuditSaveChangesInterceptor(ICurrentUser current, IClock clock)
    {
        _current = current;
        _clock = clock;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        if (eventData.Context is not null)
            Apply(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        if (eventData.Context is not null)
            Apply(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    private void Apply(DbContext context)
    {
        var now = _clock.UtcNow;
        var userId = _current.UserId;
        var username = _current.Username;

        // Audit rows are user actions. System/seed/migration writes (no authenticated principal) stamp
        // entities but do not emit audit rows (see AddAudit); login/logout are audited by the auth service.
        var auditRows = new List<AuditLog>();

        foreach (var entry in context.ChangeTracker.Entries<AuditableEntity>().ToList())
        {
            switch (entry.State)
            {
                case EntityState.Added:
                    entry.Entity.CreatedAt = now;
                    entry.Entity.CreatedBy ??= userId;
                    entry.Entity.Version = 0;
                    AddAudit(auditRows, entry, "CREATE", now, userId, username);
                    break;

                case EntityState.Modified:
                    // A soft delete is a modification flipping IsDeleted -> true.
                    var deletedNow = entry.Entity.IsDeleted &&
                                     entry.Property(nameof(AuditableEntity.IsDeleted)).IsModified;
                    if (deletedNow)
                    {
                        entry.Entity.DeletedAt = now;
                        entry.Entity.DeletedBy ??= userId;
                    }
                    entry.Entity.UpdatedAt = now;
                    entry.Entity.UpdatedBy = userId;
                    entry.Entity.Version += 1;
                    AddAudit(auditRows, entry, deletedNow ? "DELETE" : "UPDATE", now, userId, username);
                    break;

                case EntityState.Deleted:
                    // Convert hard delete into soft delete (§26.11 — never physically delete business data with history).
                    entry.State = EntityState.Modified;
                    entry.Entity.IsDeleted = true;
                    entry.Entity.DeletedAt = now;
                    entry.Entity.DeletedBy ??= userId;
                    entry.Entity.UpdatedAt = now;
                    entry.Entity.UpdatedBy = userId;
                    entry.Entity.Version += 1;
                    AddAudit(auditRows, entry, "DELETE", now, userId, username);
                    break;
            }
        }

        if (auditRows.Count > 0)
            context.Set<AuditLog>().AddRange(auditRows);
    }

    private void AddAudit(List<AuditLog> sink, EntityEntry<AuditableEntity> entry, string action,
        DateTimeOffset now, Guid? userId, string? username)
    {
        if (!_current.IsAuthenticated) return;
        var typeName = entry.Entity.GetType().Name;
        if (NonAuditedEntities.Contains(typeName)) return;

        sink.Add(new AuditLog
        {
            Id = Guid.NewGuid(),
            OccurredAt = now,
            UserId = userId,
            Username = username,
            DepartmentId = _current.DepartmentId,
            Module = ModuleFor(typeName),
            EntityType = typeName,
            EntityId = entry.Entity.Id.ToString(),
            Action = action,
            BeforeValue = action == "CREATE" ? null : Snapshot(entry, original: true),
            AfterValue = action == "DELETE" ? null : Snapshot(entry, original: false),
            IpAddress = _current.IpAddress,
            UserAgent = _current.UserAgent,
            Result = "SUCCESS",
        });
    }

    private static string ModuleFor(string entityType) => entityType switch
    {
        "User" or "Employee" or "Department" or "Role" or "Permission" or "UserRole" or "RolePermission" => "Identity",
        "Customer" or "CustomerContact" or "Product" => "MasterData",
        _ => "General",
    };

    private static string Snapshot(EntityEntry<AuditableEntity> entry, bool original)
    {
        var map = new Dictionary<string, object?>();
        foreach (var p in entry.Properties)
        {
            var name = p.Metadata.Name;
            if (SensitiveProps.Contains(name)) { map[name] = "***"; continue; }
            map[name] = original ? p.OriginalValue : p.CurrentValue;
        }
        return JsonSerializer.Serialize(map);
    }
}
