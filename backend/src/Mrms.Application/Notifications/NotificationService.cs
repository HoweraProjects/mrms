using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Domain.Auditing;
using Mrms.Domain.Enums;
using Mrms.Domain.Notifications;

namespace Mrms.Application.Notifications;

public sealed record NotificationDto(Guid Id, string EventType, string Channel, string Subject, string Content,
    string Status, DateTimeOffset? SentAt, DateTimeOffset? ReadAt, string? LinkEntityType, Guid? LinkEntityId,
    DateTimeOffset CreatedAt);

/// <summary>
/// Raises business notifications (fan-out: one row per enabled channel, §17) and serves the
/// in-app inbox. Actual delivery is done by the background dispatcher via channel providers.
/// </summary>
public class NotificationService
{
    private readonly IAppDbContext _db;
    private readonly IClock _clock;
    private readonly ICurrentUser _current;

    /// <summary>Channels every event fans out to. In-app is always on; Email/LINE rows are created and
    /// the dispatcher marks them FAILED if the channel is not configured.</summary>
    public static readonly NotificationChannel[] FanoutChannels =
    {
        NotificationChannel.InApp, NotificationChannel.Email, NotificationChannel.Line,
    };

    public NotificationService(IAppDbContext db, IClock clock, ICurrentUser current)
    {
        _db = db;
        _clock = clock;
        _current = current;
    }

    /// <summary>Creates pending notification rows for a user. No-ops when recipient is null.</summary>
    public void Raise(Guid? recipientUserId, string eventType, string subject, string content,
        string? linkEntityType = null, Guid? linkEntityId = null)
    {
        if (recipientUserId is not { } uid) return;
        foreach (var channel in FanoutChannels)
        {
            _db.Notifications.Add(new Notification
            {
                RecipientUserId = uid,
                EventType = eventType,
                Channel = channel,
                Subject = subject,
                Content = content,
                Status = NotificationStatus.Pending,
                ScheduledAt = _clock.UtcNow,
                LinkEntityType = linkEntityType,
                LinkEntityId = linkEntityId,
            });
        }
    }

    /// <summary>Resolves the login user for an employee (notifications target users, not employees).</summary>
    public async Task<Guid?> UserForEmployeeAsync(Guid? employeeId, CancellationToken ct = default)
    {
        if (employeeId is null) return null;
        return await _db.Users.AsNoTracking()
            .Where(u => u.EmployeeId == employeeId && u.IsActive)
            .Select(u => (Guid?)u.Id)
            .FirstOrDefaultAsync(ct);
    }

    public async Task<PagedResult<NotificationDto>> MyInboxAsync(PageRequest page, bool unreadOnly, CancellationToken ct = default)
    {
        var userId = _current.UserId ?? throw AppException.Unauthenticated();
        var query = _db.Notifications.AsNoTracking()
            .Where(n => n.RecipientUserId == userId && n.Channel == NotificationChannel.InApp);
        if (unreadOnly) query = query.Where(n => n.ReadAt == null);

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(n => n.CreatedAt)
            .Skip(page.Skip).Take(page.PageSize)
            .Select(n => new NotificationDto(n.Id, n.EventType, n.Channel.ToString(), n.Subject, n.Content,
                n.Status.ToString(), n.SentAt, n.ReadAt, n.LinkEntityType, n.LinkEntityId, n.CreatedAt))
            .ToListAsync(ct);
        return new PagedResult<NotificationDto>(items, page.Page, page.PageSize, total);
    }

    public async Task<int> UnreadCountAsync(CancellationToken ct = default)
    {
        var userId = _current.UserId ?? throw AppException.Unauthenticated();
        return await _db.Notifications.AsNoTracking()
            .CountAsync(n => n.RecipientUserId == userId && n.Channel == NotificationChannel.InApp && n.ReadAt == null, ct);
    }

    public async Task MarkReadAsync(Guid id, CancellationToken ct = default)
    {
        var userId = _current.UserId ?? throw AppException.Unauthenticated();
        var n = await _db.Notifications.FirstOrDefaultAsync(x => x.Id == id && x.RecipientUserId == userId, ct)
            ?? throw AppException.NotFound("找不到通知");
        n.ReadAt ??= _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
    }

    public async Task MarkAllReadAsync(CancellationToken ct = default)
    {
        var userId = _current.UserId ?? throw AppException.Unauthenticated();
        var unread = await _db.Notifications
            .Where(n => n.RecipientUserId == userId && n.Channel == NotificationChannel.InApp && n.ReadAt == null)
            .ToListAsync(ct);
        foreach (var n in unread) n.ReadAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
    }
}

/// <summary>Writes human-facing activity-timeline entries (§11 活動時間軸).</summary>
public class ActivityWriter
{
    private readonly IAppDbContext _db;
    private readonly IClock _clock;
    private readonly ICurrentUser _current;

    public ActivityWriter(IAppDbContext db, IClock clock, ICurrentUser current)
    {
        _db = db;
        _clock = clock;
        _current = current;
    }

    public void Write(string entityType, Guid entityId, string activityType, string description)
    {
        _db.ActivityLogs.Add(new ActivityLog
        {
            EntityType = entityType,
            EntityId = entityId.ToString(),
            ActivityType = activityType,
            Description = description,
            OccurredAt = _clock.UtcNow,
            UserId = _current.UserId,
            Username = _current.Username,
        });
    }

    public async Task<IReadOnlyList<ActivityLog>> TimelineAsync(string entityType, Guid entityId, CancellationToken ct = default)
        => await _db.ActivityLogs.AsNoTracking()
            .Where(a => a.EntityType == entityType && a.EntityId == entityId.ToString())
            .OrderByDescending(a => a.OccurredAt)
            .Take(200)
            .ToListAsync(ct);
}
