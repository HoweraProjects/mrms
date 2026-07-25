using Mrms.Domain.Common;
using Mrms.Domain.Enums;
using Mrms.Domain.Repair;

namespace Mrms.Domain.Quotations;

/// <summary>
/// A quotation for one repair case (§12.1 — case-scoped, may cover several devices; a case may
/// hold multiple quotations and each quotation multiple versions). Amounts live on versions.
/// </summary>
public class Quotation : AuditableEntity
{
    public Guid RepairCaseId { get; set; }
    public RepairCase? RepairCase { get; set; }
    public string QuotationNo { get; set; } = string.Empty;
    public int CurrentVersionNo { get; set; } = 1;

    /// <summary>Mirror of the current version's status for cheap listing.</summary>
    public QuotationStatus Status { get; set; } = QuotationStatus.Draft;

    public string Currency { get; set; } = "TWD";
    public DateOnly? ValidUntil { get; set; }
    public DateTimeOffset? AcceptedAt { get; set; }

    /// <summary>Customer representative who accepted (free text, §6.3 accepted_by).</summary>
    public string? AcceptedBy { get; set; }

    public ICollection<QuotationVersion> Versions { get; set; } = new List<QuotationVersion>();
}

/// <summary>An immutable-once-issued quotation version (§6.4; rule 12.1.7 — issued/accepted versions never change).</summary>
public class QuotationVersion : AuditableEntity
{
    public Guid QuotationId { get; set; }
    public Quotation? Quotation { get; set; }
    public int VersionNo { get; set; }
    public QuotationType QuotationType { get; set; } = QuotationType.Original;

    public decimal NetAmount { get; set; }
    public decimal TaxAmount { get; set; }
    /// <summary>含稅價 — the amount shown to customers (§12.4).</summary>
    public decimal GrossAmount { get; set; }

    public QuotationStatus Status { get; set; } = QuotationStatus.Draft;
    public DateTimeOffset? IssuedAt { get; set; }
    public bool Locked { get; set; }
    /// <summary>追加或調整原因 (required for ADDITIONAL / ADJUSTMENT).</summary>
    public string? Reason { get; set; }

    public ICollection<QuotationItem> Items { get; set; } = new List<QuotationItem>();
}

/// <summary>A line item on a quotation version, optionally tied to a specific case device.</summary>
public class QuotationItem : AuditableEntity
{
    public Guid QuotationVersionId { get; set; }
    public QuotationVersion? QuotationVersion { get; set; }
    public Guid? RepairCaseDeviceId { get; set; }
    public RepairCaseDevice? RepairCaseDevice { get; set; }
    public string Description { get; set; } = string.Empty;
    public decimal Quantity { get; set; } = 1;
    public decimal UnitPrice { get; set; }
    public decimal Amount { get; set; }
}
