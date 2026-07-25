using Mrms.Domain.Common;
using Mrms.Domain.Enums;
using Mrms.Domain.Repair;

namespace Mrms.Domain.Outsourcing;

/// <summary>External repair vendor master.</summary>
public class OutsourcingVendor : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? ContactPerson { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string? Address { get; set; }
    public string? Specialty { get; set; }
    public bool IsActive { get; set; } = true;
    public string? Note { get; set; }
}

/// <summary>
/// An outsourcing order for one case device (§13.1). Vendor contact data is snapshotted at creation.
/// This row is the single source of truth (§13.3) — case page / device detail / vendor history all read it.
/// </summary>
public class OutsourcingOrder : AuditableEntity
{
    public string OutsourcingNo { get; set; } = string.Empty;
    public Guid RepairCaseDeviceId { get; set; }
    public RepairCaseDevice? RepairCaseDevice { get; set; }
    public Guid VendorId { get; set; }
    public OutsourcingVendor? Vendor { get; set; }

    // Vendor snapshot (§13.1)
    public string VendorNameSnapshot { get; set; } = string.Empty;
    public string? VendorAddressSnapshot { get; set; }
    public string? VendorContactSnapshot { get; set; }
    public string? VendorPhoneSnapshot { get; set; }

    public DateOnly? OutsourcingDate { get; set; }
    public DateOnly? ExpectedShipDate { get; set; }
    public DateOnly? ExpectedCompletionDate { get; set; }
    public DateOnly? ActualCompletionDate { get; set; }
    public decimal? Cost { get; set; }
    public string? LogisticsMethod { get; set; }
    public string? TrackingNo { get; set; }
    public string? FaultDescription { get; set; }
    public string? VendorResult { get; set; }
    public string? Note { get; set; }

    public OutsourcingStatus Status { get; set; } = OutsourcingStatus.Draft;
    public DateTimeOffset? SentAt { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }

    /// <summary>Computed flag from ExpectedCompletionDate (§13.2); never a status.</summary>
    public bool IsOverdue { get; set; }
}
