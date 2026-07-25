using Mrms.Domain.Common;
using Mrms.Domain.Enums;
using Mrms.Domain.MasterData;
using Mrms.Domain.Repair;

namespace Mrms.Domain.InventorySpare;

/// <summary>
/// A company-owned spare unit (§6.5 / §14.1 — Phase 1, independent of ERP).
/// Every state change is recorded as a <see cref="SpareDeviceMovement"/> (§14.2).
/// </summary>
public class SpareDevice : AuditableEntity
{
    /// <summary>What model this unit is — references the device master catalogue entry.</summary>
    public Guid? ProductId { get; set; }
    public Product? Product { get; set; }

    public string SerialNumber { get; set; } = string.Empty;
    public string NormalizedSerialNumber { get; set; } = string.Empty;

    public SpareDeviceStatus Status { get; set; } = SpareDeviceStatus.Available;

    /// <summary>PURCHASED / REPAIRED_RETURN (§6.5 source_type).</summary>
    public string SourceType { get; set; } = "PURCHASED";

    public string? Location { get; set; }
    public Guid? CurrentCustomerId { get; set; }
    public Guid? CurrentCaseId { get; set; }
    public string? Note { get; set; }

    public ICollection<SpareDeviceMovement> Movements { get; set; } = new List<SpareDeviceMovement>();
}

/// <summary>Append-only stock movement for a spare unit (§14.2).</summary>
public class SpareDeviceMovement : AuditableEntity
{
    public Guid SpareDeviceId { get; set; }
    public SpareDevice? SpareDevice { get; set; }
    public SpareMovementType MovementType { get; set; }
    public SpareDeviceStatus StatusAfter { get; set; }
    public Guid? RepairCaseDeviceId { get; set; }
    public Guid? CustomerId { get; set; }
    public string? Reason { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
}

/// <summary>A spare loaned to a customer while their unit is being repaired (§14.4, AR-007).</summary>
public class SpareDeviceLoan : AuditableEntity
{
    public Guid SpareDeviceId { get; set; }
    public SpareDevice? SpareDevice { get; set; }
    public Guid RepairCaseDeviceId { get; set; }
    public RepairCaseDevice? RepairCaseDevice { get; set; }
    public DateTimeOffset LoanedAt { get; set; }
    public DateOnly? DueDate { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }
    /// <summary>Inspection done at return — required before the spare goes back to AVAILABLE (AC-010).</summary>
    public bool ReturnChecked { get; set; }
    public string? Note { get; set; }
}

/// <summary>
/// Direct replacement record (§14.3, AR-006): the replacement unit transfers to the customer
/// permanently; the customer's original faulty unit becomes company stock pending follow-up repair.
/// Never treated as "the original device was repaired" (§26.6).
/// </summary>
public class ReplacementRecord : AuditableEntity
{
    public Guid RepairCaseDeviceId { get; set; }
    public RepairCaseDevice? RepairCaseDevice { get; set; }
    public Guid ReplacementSpareId { get; set; }
    public SpareDevice? ReplacementSpare { get; set; }
    public string OriginalSerialNumber { get; set; } = string.Empty;
    /// <summary>The spare row created from the customer's original unit (待後續維修).</summary>
    public Guid? OriginalAsSpareId { get; set; }
    public DateTimeOffset ReplacedAt { get; set; }
    public string? Reason { get; set; }
}

/// <summary>Delivery / return-to-customer record for a case (§5 ReturnRecord; created by the deliver command).</summary>
public class ReturnRecord : AuditableEntity
{
    public Guid RepairCaseId { get; set; }
    public RepairCase? RepairCase { get; set; }
    public DateTimeOffset ReturnedAt { get; set; }
    public string? Recipient { get; set; }
    public string? Method { get; set; }
    public string? Note { get; set; }
    /// <summary>JSON array of delivered RepairCaseDevice ids.</summary>
    public string DeviceIdsJson { get; set; } = "[]";
}
