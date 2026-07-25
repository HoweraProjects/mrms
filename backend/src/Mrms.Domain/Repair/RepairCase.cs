using Mrms.Domain.Common;
using Mrms.Domain.CustomerContract;
using Mrms.Domain.Enums;
using Mrms.Domain.Identity;
using Mrms.Domain.MasterData;

namespace Mrms.Domain.Repair;

/// <summary>
/// A repair intake case (SRS §6.1). Header only — device-level truth lives on
/// <see cref="RepairCaseDevice"/> rows (DR-004: no case-level direct-replacement boolean;
/// the case shows aggregates computed from devices, AR-010).
/// </summary>
public class RepairCase : AuditableEntity
{
    public string RepairReceiptNo { get; set; } = string.Empty;
    public DateOnly ReceivedDate { get; set; }
    public Guid CustomerId { get; set; }
    public Customer? Customer { get; set; }

    /// <summary>案號 — external project/case reference.</summary>
    public string ProjectNo { get; set; } = string.Empty;

    public Guid AcceptedByEmployeeId { get; set; }
    public Employee? AcceptedByEmployee { get; set; }

    public Guid? TechnicalReceivedBy { get; set; }
    public DateTimeOffset? TechnicalReceivedAt { get; set; }

    public bool IsUrgent { get; set; }

    /// <summary>Contract in force at intake time (auto-selected; nullable).</summary>
    public Guid? ContractId { get; set; }
    public Contract? Contract { get; set; }

    public decimal TotalNetAmount { get; set; }
    public decimal TotalTaxAmount { get; set; }
    public decimal TotalGrossAmount { get; set; }
    public string Currency { get; set; } = "TWD";

    public CaseStatus CaseStatus { get; set; } = CaseStatus.Draft;
    public string? Remarks { get; set; }
    public string? CancelReason { get; set; }

    public ICollection<RepairCaseDevice> Devices { get; set; } = new List<RepairCaseDevice>();
}

/// <summary>
/// One physical device inside a case (DR-001/002 — one row per device/serial).
/// Primary status per §10.1; auxiliary flags per §10.2 never replace the status (DR-005).
/// </summary>
public class RepairCaseDevice : AuditableEntity
{
    public Guid RepairCaseId { get; set; }
    public RepairCase? RepairCase { get; set; }

    /// <summary>案件內項次.</summary>
    public int LineNo { get; set; }

    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }
    public Guid? DeviceId { get; set; }
    public Device? Device { get; set; }

    public string SerialNumber { get; set; } = string.Empty;
    public string NormalizedSerialNumber { get; set; } = string.Empty;

    public DateOnly? EstimatedCompletionDate { get; set; }
    public DateOnly? ActualCompletionDate { get; set; }
    public DateTimeOffset? RepairStartedAt { get; set; }
    public DateTimeOffset? RepairCompletedAt { get; set; }
    public Guid? RepairEmployeeId { get; set; }
    public Employee? RepairEmployee { get; set; }
    public decimal RepairHours { get; set; }

    public DeviceRepairStatus RepairStatus { get; set; } = DeviceRepairStatus.PendingReceipt;
    public string? RepairSubStatus { get; set; }

    /// <summary>INTERNAL / OUTSOURCED (§6.2 repair_method).</summary>
    public RepairMethod RepairMethod { get; set; } = RepairMethod.Internal;

    public string? FailureCause { get; set; }
    public string? RepairAction { get; set; }
    public string? RepairResult { get; set; }
    public string? TestResult { get; set; }
    public string? Note { get; set; }
    public string? CancelReason { get; set; }

    // §10.2 auxiliary flags — computed/derived, never the primary status (DR-005).
    public bool IsOverdue { get; set; }
    public bool DirectReplacement { get; set; }
    public bool SpareProvided { get; set; }
    public bool AwaitingParts { get; set; }
    public bool AwaitingVendorReturn { get; set; }

    public bool Returned { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }

    public ICollection<RepairPart> Parts { get; set; } = new List<RepairPart>();
}

/// <summary>A part consumed while repairing one device (§11 更換零件).</summary>
public class RepairPart : AuditableEntity
{
    public Guid RepairCaseDeviceId { get; set; }
    public RepairCaseDevice? RepairCaseDevice { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? PartNo { get; set; }
    public decimal Quantity { get; set; } = 1;
    public decimal? UnitPrice { get; set; }
    public string? Note { get; set; }
}
