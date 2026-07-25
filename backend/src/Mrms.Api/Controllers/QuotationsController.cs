using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.Quotations;

namespace Mrms.Api.Controllers;

[Route("api/quotations")]
public sealed class QuotationsController : ApiControllerBase
{
    private readonly QuotationService _service;
    public QuotationsController(QuotationService service) => _service = service;

    [HasPermission("Quotation.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] QuotationFilter filter, CancellationToken ct)
        => PagedEnvelope(await _service.ListAsync(filter, ct));

    [HasPermission("Quotation.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _service.GetAsync(id, ct));

    [HasPermission("Quotation.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateQuotationRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _service.CreateAsync(request, ct) });

    [HasPermission("Quotation.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> UpdateDraft(Guid id, [FromBody] UpdateDraftRequest request, CancellationToken ct)
    {
        await _service.UpdateDraftAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    // ── §20.2 command APIs ────────────────────────────────────────────
    [HasPermission("Quotation.Submit")]
    [HttpPost("{id:guid}/issue")]
    public async Task<IActionResult> Issue(Guid id, [FromBody] IssueRequest request, CancellationToken ct)
    {
        await _service.IssueAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("Quotation.Submit")]
    [HttpPost("{id:guid}/send-for-confirmation")]
    public async Task<IActionResult> SendForConfirmation(Guid id, CancellationToken ct)
    {
        await _service.SendForConfirmationAsync(id, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("Quotation.Approve")]
    [HttpPost("{id:guid}/accept")]
    public async Task<IActionResult> Accept(Guid id, [FromBody] AcceptRequest request, CancellationToken ct)
    {
        await _service.AcceptAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("Quotation.Approve")]
    [HttpPost("{id:guid}/reject")]
    public async Task<IActionResult> Reject(Guid id, [FromBody] RejectRequest request, CancellationToken ct)
    {
        await _service.RejectAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("Quotation.Create")]
    [HttpPost("{id:guid}/new-version")]
    public async Task<IActionResult> NewVersion(Guid id, [FromBody] NewVersionRequest request, CancellationToken ct)
        => OkEnvelope(new { versionNo = await _service.NewVersionAsync(id, request, ct) });
}
