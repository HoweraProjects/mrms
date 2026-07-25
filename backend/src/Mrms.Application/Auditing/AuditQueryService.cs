using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;

namespace Mrms.Application.Auditing;

public sealed record AuditLogDto(Guid Id, DateTimeOffset OccurredAt, Guid? UserId, string? Username, string Module,
    string EntityType, string? EntityId, string Action, string? Reason, string Result,
    string? BeforeValue, string? AfterValue, string? IpAddress);

public sealed class AuditLogFilter : PageRequest
{
    public string? Module { get; set; }
    public string? EntityType { get; set; }
    public string? Action { get; set; }
    public DateTimeOffset? From { get; set; }
    public DateTimeOffset? To { get; set; }
}

public class AuditQueryService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _current;

    public AuditQueryService(IAppDbContext db, ICurrentUser current)
    {
        _db = db;
        _current = current;
    }

    public async Task<PagedResult<AuditLogDto>> ListAsync(AuditLogFilter filter, CancellationToken ct = default)
    {
        var query = _db.AuditLogs.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(filter.Module)) query = query.Where(a => a.Module == filter.Module);
        if (!string.IsNullOrWhiteSpace(filter.EntityType)) query = query.Where(a => a.EntityType == filter.EntityType);
        if (!string.IsNullOrWhiteSpace(filter.Action)) query = query.Where(a => a.Action == filter.Action);
        if (filter.From is { } from) query = query.Where(a => a.OccurredAt >= from);
        if (filter.To is { } to) query = query.Where(a => a.OccurredAt <= to);
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var s = filter.Search.Trim();
            query = query.Where(a => a.EntityType.Contains(s) || (a.Username != null && a.Username.Contains(s))
                                     || (a.EntityId != null && a.EntityId.Contains(s)));
        }

        var total = await query.CountAsync(ct);

        // Field-level redaction (SRS §18.2): only ViewAudit holders see before/after values.
        var canSeeValues = _current.HasPermission("AuditLog.ViewAudit");

        var rows = await query.OrderByDescending(a => a.OccurredAt)
            .Skip(filter.Skip).Take(filter.PageSize)
            .Select(a => new AuditLogDto(a.Id, a.OccurredAt, a.UserId, a.Username, a.Module, a.EntityType,
                a.EntityId, a.Action, a.Reason, a.Result, a.BeforeValue, a.AfterValue, a.IpAddress))
            .ToListAsync(ct);

        if (!canSeeValues)
            rows = rows.Select(r => r with { BeforeValue = null, AfterValue = null }).ToList();

        return new PagedResult<AuditLogDto>(rows, filter.Page, filter.PageSize, total);
    }
}
