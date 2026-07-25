using Mrms.Domain.Common;

namespace Mrms.Domain.Auditing;

/// <summary>
/// Append-only audit record (SRS §18). One row per material change / event. Entity-level snapshots are
/// stored as JSON in <see cref="BeforeValue"/> / <see cref="AfterValue"/>; field-level rows may set <see cref="FieldName"/>.
/// Audit rows are never updated or deleted.
/// </summary>
public class AuditLog : Entity
{
    public DateTimeOffset OccurredAt { get; set; }
    public Guid? UserId { get; set; }
    public string? Username { get; set; }
    public Guid? DepartmentId { get; set; }

    public string Module { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public string? EntityId { get; set; }
    public string Action { get; set; } = string.Empty;

    public string? FieldName { get; set; }
    public string? BeforeValue { get; set; }
    public string? AfterValue { get; set; }
    public string? Reason { get; set; }

    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public Guid? BatchId { get; set; }

    /// <summary>Outcome of the audited operation, e.g. SUCCESS / FAILURE.</summary>
    public string Result { get; set; } = "SUCCESS";
}
