using Mrms.Domain.Common;

namespace Mrms.Domain.Attachments;

/// <summary>
/// A logical document attached to any supported entity (§16.1). Content updates append an
/// <see cref="AttachmentVersion"/> (AR-009 — old versions retained, never overwritten §16.4).
/// Soft-deleted only; restorable (§16.2).
/// </summary>
public class Attachment : AuditableEntity
{
    /// <summary>Owning entity type, e.g. CUSTOMER, CONTRACT, DEVICE, REPAIR_CASE, REPAIR_DEVICE, QUOTATION, OUTSOURCING, SPARE, REPLACEMENT, RETURN.</summary>
    public string EntityType { get; set; } = string.Empty;
    public Guid EntityId { get; set; }
    public string DocumentType { get; set; } = "GENERAL";
    public string DisplayName { get; set; } = string.Empty;
    public Guid? CurrentVersionId { get; set; }

    public bool Confidential { get; set; }
    public bool WatermarkOnDownload { get; set; }

    public ICollection<AttachmentVersion> Versions { get; set; } = new List<AttachmentVersion>();
}

/// <summary>An immutable stored file version.</summary>
public class AttachmentVersion : AuditableEntity
{
    public Guid AttachmentId { get; set; }
    public Attachment? Attachment { get; set; }
    public int VersionNo { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public long SizeBytes { get; set; }
    public string StoragePath { get; set; } = string.Empty;
    public string? Sha256 { get; set; }
}
