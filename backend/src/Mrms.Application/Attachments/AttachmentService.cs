using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Domain.Attachments;
using Mrms.Domain.Auditing;
using Mrms.Domain.SystemConfig;

namespace Mrms.Application.Attachments;

public sealed record AttachmentDto(Guid Id, string EntityType, Guid EntityId, string DocumentType,
    string DisplayName, bool Confidential, bool WatermarkOnDownload, int CurrentVersionNo, string FileName,
    string ContentType, long SizeBytes, DateTimeOffset UpdatedAt, bool Deleted,
    IReadOnlyList<AttachmentVersionDto> Versions);

public sealed record AttachmentVersionDto(Guid Id, int VersionNo, string FileName, string ContentType,
    long SizeBytes, DateTimeOffset CreatedAt);

public sealed record UploadMeta(string EntityType, Guid EntityId, string DocumentType, string? DisplayName,
    bool Confidential, bool WatermarkOnDownload);

public sealed record DownloadPayload(Stream Content, string FileName, string ContentType, bool WatermarkApplied);

/// <summary>
/// Attachment module (§16): whitelist-validated uploads, version-append updates (AR-009),
/// soft delete/restore, and audited downloads with a watermark pipeline hook.
/// </summary>
public class AttachmentService
{
    /// <summary>§16.4 first-phase allowed types; executables are always rejected.</summary>
    private static readonly Dictionary<string, string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        [".pdf"] = "application/pdf",
        [".png"] = "image/png",
        [".jpg"] = "image/jpeg",
        [".jpeg"] = "image/jpeg",
        [".docx"] = "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        [".xlsx"] = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    };

    /// <summary>Maps an attachment owner entity type to the permission module guarding it (§16.1).</summary>
    public static string ModuleFor(string entityType) => entityType.ToUpperInvariant() switch
    {
        "CUSTOMER" or "CONTRACT" => "CustomerContract",
        "DEVICE" or "PRODUCT" => "MasterData",
        "REPAIR_CASE" => "RepairCase",
        "REPAIR_DEVICE" => "DeviceRepair",
        "QUOTATION" => "Quotation",
        "OUTSOURCING" => "Outsourcing",
        "SPARE" or "REPLACEMENT" or "RETURN" => "SpareReplacement",
        _ => "MasterData",
    };

    private readonly IAppDbContext _db;
    private readonly IFileStorage _storage;
    private readonly ICurrentUser _current;
    private readonly IClock _clock;
    private readonly ISystemParams _params;

    public AttachmentService(IAppDbContext db, IFileStorage storage, ICurrentUser current, IClock clock, ISystemParams systemParams)
    {
        _db = db;
        _storage = storage;
        _current = current;
        _clock = clock;
        _params = systemParams;
    }

    public async Task<IReadOnlyList<AttachmentDto>> ListAsync(string entityType, Guid entityId, bool includeDeleted, CancellationToken ct = default)
    {
        var query = _db.Attachments.AsNoTracking()
            .Where(a => a.EntityType == entityType.ToUpperInvariant() && a.EntityId == entityId);
        if (includeDeleted) query = query.IgnoreQueryFilters()
            .Where(a => a.EntityType == entityType.ToUpperInvariant() && a.EntityId == entityId);

        var rows = await query.Include(a => a.Versions.OrderByDescending(v => v.VersionNo)).ToListAsync(ct);
        return rows.Select(ToDto).ToList();
    }

    public async Task<AttachmentDto> UploadAsync(UploadMeta meta, string fileName, string? contentType,
        Stream content, CancellationToken ct = default)
    {
        var (ext, resolvedType) = ValidateFile(fileName, contentType);
        var maxMb = await _params.GetIntAsync(ParamKeys.AttachmentMaxMb, 20, ct);

        // Buffer to measure size + hash (uploads are bounded by maxMb).
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, ct);
        if (buffer.Length == 0) throw AppException.Validation("檔案內容為空");
        if (buffer.Length > maxMb * 1024L * 1024L)
            throw AppException.Validation($"檔案超過上限 {maxMb} MB");
        buffer.Position = 0;
        var sha256 = Convert.ToHexString(await SHA256.HashDataAsync(buffer, ct));
        buffer.Position = 0;

        var attachment = new Attachment
        {
            EntityType = meta.EntityType.ToUpperInvariant(),
            EntityId = meta.EntityId,
            DocumentType = string.IsNullOrWhiteSpace(meta.DocumentType) ? "GENERAL" : meta.DocumentType.Trim(),
            DisplayName = string.IsNullOrWhiteSpace(meta.DisplayName) ? fileName : meta.DisplayName!.Trim(),
            Confidential = meta.Confidential,
            WatermarkOnDownload = meta.WatermarkOnDownload,
        };
        _db.Attachments.Add(attachment);
        await AddVersionAsync(attachment, 1, fileName, resolvedType, buffer, sha256, ct);

        Audit("UPLOAD", attachment, fileName);
        await _db.SaveChangesAsync(ct);
        return await GetDtoAsync(attachment.Id, ct);
    }

    /// <summary>Uploads a new version of an existing attachment (AR-009 — old versions retained).</summary>
    public async Task<AttachmentDto> UploadVersionAsync(Guid attachmentId, string fileName, string? contentType,
        Stream content, CancellationToken ct = default)
    {
        var attachment = await _db.Attachments.Include(a => a.Versions)
            .FirstOrDefaultAsync(a => a.Id == attachmentId, ct)
            ?? throw AppException.NotFound("找不到附件");

        var (_, resolvedType) = ValidateFile(fileName, contentType);
        var maxMb = await _params.GetIntAsync(ParamKeys.AttachmentMaxMb, 20, ct);
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, ct);
        if (buffer.Length > maxMb * 1024L * 1024L)
            throw AppException.Validation($"檔案超過上限 {maxMb} MB");
        buffer.Position = 0;
        var sha256 = Convert.ToHexString(await SHA256.HashDataAsync(buffer, ct));
        buffer.Position = 0;

        var nextVersion = (attachment.Versions.Select(v => (int?)v.VersionNo).Max() ?? 0) + 1;
        await AddVersionAsync(attachment, nextVersion, fileName, resolvedType, buffer, sha256, ct);

        Audit("UPLOAD_VERSION", attachment, fileName);
        await _db.SaveChangesAsync(ct);
        return await GetDtoAsync(attachment.Id, ct);
    }

    /// <summary>Audited download of a specific (or current) version. Watermarking is applied per flags
    /// via the watermark pipeline (Phase 1: recorded and audited — see README Assumption).</summary>
    public async Task<DownloadPayload> DownloadAsync(Guid attachmentId, Guid? versionId, CancellationToken ct = default)
    {
        var attachment = await _db.Attachments.AsNoTracking().Include(a => a.Versions)
            .FirstOrDefaultAsync(a => a.Id == attachmentId, ct)
            ?? throw AppException.NotFound("找不到附件");

        var version = versionId is { } vid
            ? attachment.Versions.FirstOrDefault(v => v.Id == vid) ?? throw AppException.NotFound("找不到附件版本")
            : attachment.Versions.OrderByDescending(v => v.VersionNo).First();

        var stream = await _storage.OpenReadAsync(version.StoragePath, ct);

        Audit("DOWNLOAD", attachment, version.FileName,
            attachment.WatermarkOnDownload
                ? $"{{\"watermark\":true,\"user\":\"{_current.Username}\",\"at\":\"{_clock.UtcNow:O}\"}}"
                : null);
        await _db.SaveChangesAsync(ct);

        return new DownloadPayload(stream, version.FileName, version.ContentType, attachment.WatermarkOnDownload);
    }

    public async Task UpdateFlagsAsync(Guid id, bool confidential, bool watermarkOnDownload, string? documentType,
        string? displayName, CancellationToken ct = default)
    {
        var attachment = await _db.Attachments.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw AppException.NotFound("找不到附件");
        attachment.Confidential = confidential;
        attachment.WatermarkOnDownload = watermarkOnDownload;
        if (!string.IsNullOrWhiteSpace(documentType)) attachment.DocumentType = documentType.Trim();
        if (!string.IsNullOrWhiteSpace(displayName)) attachment.DisplayName = displayName.Trim();
        await _db.SaveChangesAsync(ct);
    }

    public async Task SoftDeleteAsync(Guid id, CancellationToken ct = default)
    {
        var attachment = await _db.Attachments.FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw AppException.NotFound("找不到附件");
        attachment.IsDeleted = true;
        Audit("DELETE", attachment, attachment.DisplayName);
        await _db.SaveChangesAsync(ct);
    }

    public async Task RestoreAsync(Guid id, CancellationToken ct = default)
    {
        var attachment = await _db.Attachments.IgnoreQueryFilters().FirstOrDefaultAsync(a => a.Id == id, ct)
            ?? throw AppException.NotFound("找不到附件");
        attachment.IsDeleted = false;
        attachment.DeletedAt = null;
        attachment.DeletedBy = null;
        Audit("RESTORE", attachment, attachment.DisplayName);
        await _db.SaveChangesAsync(ct);
    }

    // ── Internals ─────────────────────────────────────────────────────
    private async Task AddVersionAsync(Attachment attachment, int versionNo, string fileName, string contentType,
        MemoryStream buffer, string sha256, CancellationToken ct)
    {
        var safeName = Path.GetFileName(fileName);
        var storagePath = await _storage.SaveAsync(
            $"{attachment.EntityType.ToLowerInvariant()}/{attachment.EntityId}/{attachment.Id}/v{versionNo}_{safeName}",
            buffer, ct);
        var version = new AttachmentVersion
        {
            AttachmentId = attachment.Id,
            VersionNo = versionNo,
            FileName = safeName,
            ContentType = contentType,
            SizeBytes = buffer.Length,
            StoragePath = storagePath,
            Sha256 = sha256,
        };
        _db.AttachmentVersions.Add(version);
        attachment.CurrentVersionId = version.Id;
    }

    private static (string Ext, string ContentType) ValidateFile(string fileName, string? contentType)
    {
        var ext = Path.GetExtension(fileName);
        if (string.IsNullOrWhiteSpace(ext) || !AllowedExtensions.TryGetValue(ext, out var resolved))
            throw AppException.Validation($"不支援的檔案類型（僅允許 PDF/PNG/JPG/JPEG/DOCX/XLSX）：{fileName}");
        return (ext, contentType is { Length: > 0 } ? contentType : resolved);
    }

    private void Audit(string action, Attachment attachment, string fileName, string? extra = null)
        => _db.AuditLogs.Add(new AuditLog
        {
            OccurredAt = _clock.UtcNow,
            UserId = _current.UserId,
            Username = _current.Username,
            Module = "Attachment",
            EntityType = "Attachment",
            EntityId = attachment.Id.ToString(),
            Action = action,
            AfterValue = extra ?? $"{{\"file\":\"{fileName}\",\"owner\":\"{attachment.EntityType}:{attachment.EntityId}\"}}",
            Result = "SUCCESS",
        });

    private async Task<AttachmentDto> GetDtoAsync(Guid id, CancellationToken ct)
    {
        var a = await _db.Attachments.AsNoTracking().Include(x => x.Versions.OrderByDescending(v => v.VersionNo))
            .FirstAsync(x => x.Id == id, ct);
        return ToDto(a);
    }

    private static AttachmentDto ToDto(Attachment a)
    {
        var current = a.Versions.OrderByDescending(v => v.VersionNo).FirstOrDefault();
        return new AttachmentDto(a.Id, a.EntityType, a.EntityId, a.DocumentType, a.DisplayName, a.Confidential,
            a.WatermarkOnDownload, current?.VersionNo ?? 0, current?.FileName ?? string.Empty,
            current?.ContentType ?? string.Empty, current?.SizeBytes ?? 0, a.UpdatedAt ?? a.CreatedAt, a.IsDeleted,
            a.Versions.OrderByDescending(v => v.VersionNo)
                .Select(v => new AttachmentVersionDto(v.Id, v.VersionNo, v.FileName, v.ContentType, v.SizeBytes, v.CreatedAt))
                .ToList());
    }
}
