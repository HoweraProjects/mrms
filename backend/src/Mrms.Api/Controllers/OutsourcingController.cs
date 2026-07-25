using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.Common;
using Mrms.Application.Outsourcing;
using Mrms.Application.Repair;

namespace Mrms.Api.Controllers;

[Route("api/outsourcing-vendors")]
public sealed class OutsourcingVendorsController : ApiControllerBase
{
    private readonly OutsourcingService _service;
    public OutsourcingVendorsController(OutsourcingService service) => _service = service;

    [HasPermission("Outsourcing.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] PageRequest page, CancellationToken ct)
        => PagedEnvelope(await _service.ListVendorsAsync(page, ct));

    [HasPermission("MasterData.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] UpsertVendorRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _service.CreateVendorAsync(request, ct) });

    [HasPermission("MasterData.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpsertVendorRequest request, CancellationToken ct)
    {
        await _service.UpdateVendorAsync(id, request, ct);
        return OkEnvelope(new { id });
    }
}

[Route("api/outsourcing-orders")]
public sealed class OutsourcingOrdersController : ApiControllerBase
{
    private readonly OutsourcingService _service;
    public OutsourcingOrdersController(OutsourcingService service) => _service = service;

    [HasPermission("Outsourcing.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] OrderFilter filter, CancellationToken ct)
        => PagedEnvelope(await _service.ListOrdersAsync(filter, ct));

    [HasPermission("Outsourcing.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _service.GetOrderAsync(id, ct));

    [HasPermission("Outsourcing.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateOrderRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _service.CreateOrderAsync(request, ct) });

    [HasPermission("Outsourcing.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateOrderRequest request, CancellationToken ct)
    {
        await _service.UpdateOrderAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    // ── §20.2 command APIs ────────────────────────────────────────────
    [HasPermission("Outsourcing.Edit")]
    [HttpPost("{id:guid}/send")]
    public async Task<IActionResult> Send(Guid id, CancellationToken ct)
    {
        await _service.SendAsync(id, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("Outsourcing.Edit")]
    [HttpPost("{id:guid}/receive")]
    public async Task<IActionResult> Receive(Guid id, [FromBody] ReceiveOrderRequest request, CancellationToken ct)
    {
        await _service.ReceiveAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("Outsourcing.Edit")]
    [HttpPost("{id:guid}/progress")]
    public async Task<IActionResult> Progress(Guid id, [FromBody] ProgressRequest request, CancellationToken ct)
    {
        await _service.MarkProgressAsync(id, request.Status, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("Outsourcing.Edit")]
    [HttpPost("{id:guid}/cancel")]
    public async Task<IActionResult> Cancel(Guid id, [FromBody] CancelRequest request, CancellationToken ct)
    {
        await _service.CancelAsync(id, request, ct);
        return OkEnvelope(new { id });
    }
}

public sealed record ProgressRequest(string Status);
