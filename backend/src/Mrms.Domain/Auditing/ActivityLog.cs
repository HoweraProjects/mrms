using Mrms.Domain.Common;

namespace Mrms.Domain.Auditing;

/// <summary>Human-facing activity timeline entry for an entity (SRS §11 活動時間軸). Lighter than an <see cref="AuditLog"/>.</summary>
public class ActivityLog : Entity
{
    public string EntityType { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string ActivityType { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public DateTimeOffset OccurredAt { get; set; }
    public Guid? UserId { get; set; }
    public string? Username { get; set; }
}
