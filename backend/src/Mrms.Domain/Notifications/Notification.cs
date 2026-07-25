using Mrms.Domain.Common;
using Mrms.Domain.Enums;

namespace Mrms.Domain.Notifications;

/// <summary>
/// One notification delivery to one user over one channel (§17.2). A business event fans out to
/// one row per enabled channel; channels are pluggable providers (§17.1 — flow never binds to a channel).
/// </summary>
public class Notification : AuditableEntity
{
    /// <summary>Event key, e.g. REPAIR_ASSIGNED, DUE_SOON, OVERDUE, OUTSOURCING_DUE, QUOTE_WAITING, CONTRACT_EXPIRING, SPARE_LOAN_OVERDUE, COMPLETED_AWAITING_DELIVERY (§17.3).</summary>
    public string EventType { get; set; } = string.Empty;
    public Guid RecipientUserId { get; set; }
    public NotificationChannel Channel { get; set; } = NotificationChannel.InApp;
    public string Subject { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public NotificationStatus Status { get; set; } = NotificationStatus.Pending;
    public DateTimeOffset? ScheduledAt { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public DateTimeOffset? ReadAt { get; set; }
    public string? ErrorMessage { get; set; }
    public int RetryCount { get; set; }

    /// <summary>Optional deep-link target for the SPA (entity type + id).</summary>
    public string? LinkEntityType { get; set; }
    public Guid? LinkEntityId { get; set; }
}
