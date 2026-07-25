using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Mrms.Application.Abstractions;
using Mrms.Application.Attachments;
using Mrms.Application.Common;

namespace Mrms.Api.Controllers;

/// <summary>
/// Attachments (§16). Permission is resolved dynamically from the owning entity type
/// ({module}.Upload / {module}.Download / {module}.View), so the check happens in-code.
/// </summary>
[Route("api/attachments")]
[Authorize]
public sealed class AttachmentsController : ApiControllerBase
{
    private readonly AttachmentService _service;
    private readonly ICurrentUser _current;

    public AttachmentsController(AttachmentService service, ICurrentUser current)
    {
        _service = service;
        _current = current;
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string entityType, [FromQuery] Guid entityId,
        [FromQuery] bool includeDeleted = false, CancellationToken ct = default)
    {
        RequireModulePermission(entityType, "View");
        return OkEnvelope(await _service.ListAsync(entityType, entityId, includeDeleted, ct));
    }

    [HttpPost]
    [RequestSizeLimit(64L * 1024 * 1024)]
    public async Task<IActionResult> Upload([FromForm] string entityType, [FromForm] Guid entityId,
        [FromForm] string documentType, [FromForm] string? displayName, [FromForm] bool confidential,
        [FromForm] bool watermarkOnDownload, IFormFile file, CancellationToken ct = default)
    {
        RequireModulePermission(entityType, "Upload");
        await using var stream = file.OpenReadStream();
        var meta = new UploadMeta(entityType, entityId, documentType, displayName, confidential, watermarkOnDownload);
        return CreatedEnvelope(await _service.UploadAsync(meta, file.FileName, file.ContentType, stream, ct));
    }

    [HttpPost("{id:guid}/versions")]
    [RequestSizeLimit(64L * 1024 * 1024)]
    public async Task<IActionResult> UploadVersion(Guid id, [FromForm] string entityType, IFormFile file, CancellationToken ct = default)
    {
        RequireModulePermission(entityType, "Upload");
        await using var stream = file.OpenReadStream();
        return CreatedEnvelope(await _service.UploadVersionAsync(id, file.FileName, file.ContentType, stream, ct));
    }

    [HttpGet("{id:guid}/download")]
    public async Task<IActionResult> Download(Guid id, [FromQuery] string entityType, [FromQuery] Guid? versionId,
        CancellationToken ct = default)
    {
        RequireModulePermission(entityType, "Download");
        var payload = await _service.DownloadAsync(id, versionId, ct);
        // Watermark flag surfaces to the client; server-side pixel watermarking is a Phase-1 assumption (README).
        Response.Headers["X-Watermark"] = payload.WatermarkApplied ? "required" : "none";
        return File(payload.Content, payload.ContentType, payload.FileName);
    }

    [HttpPut("{id:guid}/flags")]
    public async Task<IActionResult> UpdateFlags(Guid id, [FromBody] UpdateFlagsRequest request, CancellationToken ct = default)
    {
        RequireModulePermission(request.EntityType, "Upload");
        await _service.UpdateFlagsAsync(id, request.Confidential, request.WatermarkOnDownload,
            request.DocumentType, request.DisplayName, ct);
        return OkEnvelope(new { id });
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] string entityType, CancellationToken ct = default)
    {
        RequireModulePermission(entityType, "Upload");
        await _service.SoftDeleteAsync(id, ct);
        return OkEnvelope(new { id });
    }

    [HttpPost("{id:guid}/restore")]
    public async Task<IActionResult> Restore(Guid id, [FromQuery] string entityType, CancellationToken ct = default)
    {
        RequireModulePermission(entityType, "Upload");
        await _service.RestoreAsync(id, ct);
        return OkEnvelope(new { id });
    }

    private void RequireModulePermission(string entityType, string action)
    {
        var module = AttachmentService.ModuleFor(entityType);
        var code = $"{module}.{action}";
        // View fallback: modules without a dedicated Download in the catalogue gate on View.
        if (!_current.HasPermission(code) && !(action == "Download" && _current.HasPermission($"{module}.View")))
            throw AppException.Forbidden($"缺少附件權限：{code}");
    }
}

public sealed record UpdateFlagsRequest(string EntityType, bool Confidential, bool WatermarkOnDownload,
    string? DocumentType, string? DisplayName);
