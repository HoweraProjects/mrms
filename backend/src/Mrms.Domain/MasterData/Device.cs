using Mrms.Domain.Common;

namespace Mrms.Domain.MasterData;

/// <summary>
/// Device master record — a concrete physical unit owned by a customer, identified by its
/// normalized serial number (DR-003; unique per §7.4). Scanning a known serial auto-fills
/// product / customer / warranty / contract (FR-SCAN-002, AC-004).
/// </summary>
public class Device : AuditableEntity
{
    public Guid ProductId { get; set; }
    public Product? Product { get; set; }
    public Guid? CustomerId { get; set; }
    public Customer? Customer { get; set; }

    /// <summary>Serial number as displayed (original input after trim).</summary>
    public string SerialNumber { get; set; } = string.Empty;

    /// <summary>Normalized serial (trimmed, control chars stripped, uppercased) — the unique identity.</summary>
    public string NormalizedSerialNumber { get; set; } = string.Empty;

    public DateOnly? PurchasedDate { get; set; }
    public DateOnly? WarrantyStart { get; set; }
    public DateOnly? WarrantyEnd { get; set; }
    public string? Location { get; set; }
    public bool IsActive { get; set; } = true;
    public string? Note { get; set; }
}
