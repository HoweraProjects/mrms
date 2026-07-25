using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.InventorySpare;
using Mrms.Application.Outsourcing;
using Mrms.Application.Repair;

namespace Mrms.Api.Controllers;

[Route("api/repair-case-devices")]
public sealed class RepairCaseDevicesController : ApiControllerBase
{
    private readonly RepairDeviceService _devices;
    private readonly SpareService _spares;
    private readonly OutsourcingService _outsourcing;

    public RepairCaseDevicesController(RepairDeviceService devices, SpareService spares, OutsourcingService outsourcing)
    {
        _devices = devices;
        _spares = spares;
        _outsourcing = outsourcing;
    }

    [HasPermission("DeviceRepair.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] DeviceFilter filter, CancellationToken ct)
        => PagedEnvelope(await _devices.ListAsync(filter, ct));

    [HasPermission("DeviceRepair.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _devices.GetAsync(id, ct));

    [HasPermission("DeviceRepair.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateDeviceRequest request, CancellationToken ct)
    {
        await _devices.UpdateAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    // ── §20.2 command APIs ────────────────────────────────────────────
    [HasPermission("RepairCase.Edit")]
    [HttpPost("scan")]
    public async Task<IActionResult> Scan([FromBody] ScanRequest request, CancellationToken ct)
        => OkEnvelope(await _devices.ScanAsync(request, ct));

    [HasPermission("DeviceRepair.Edit")]
    [HttpPost("batch-update")]
    public async Task<IActionResult> BatchUpdate([FromBody] BatchUpdateRequest request, CancellationToken ct)
        => OkEnvelope(new { results = await _devices.BatchUpdateAsync(request, ct) });

    [HasPermission("DeviceRepair.Edit")]
    [HttpPost("{id:guid}/start-repair")]
    public async Task<IActionResult> StartRepair(Guid id, CancellationToken ct)
    {
        await _devices.StartRepairAsync(id, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("DeviceRepair.Edit")]
    [HttpPost("{id:guid}/complete")]
    public async Task<IActionResult> Complete(Guid id, [FromBody] CompleteDeviceRequest request, CancellationToken ct)
    {
        await _devices.CompleteAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("DeviceRepair.Edit")]
    [HttpPost("{id:guid}/cancel")]
    public async Task<IActionResult> Cancel(Guid id, [FromBody] CancelRequest request, CancellationToken ct)
    {
        await _devices.CancelAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    /// <summary>Creates an outsourcing order for this device; body may request immediate send (AR-003).</summary>
    [HasPermission("Outsourcing.Create")]
    [HttpPost("{id:guid}/outsource")]
    public async Task<IActionResult> Outsource(Guid id, [FromBody] OutsourceDeviceRequest request, CancellationToken ct)
    {
        var orderId = await _outsourcing.CreateOrderAsync(new CreateOrderRequest(id, request.VendorId,
            request.OutsourcingDate, request.ExpectedShipDate, request.ExpectedCompletionDate, request.Cost,
            request.LogisticsMethod, request.TrackingNo, request.FaultDescription, request.Note), ct);
        if (request.SendImmediately)
            await _outsourcing.SendAsync(orderId, ct);
        return CreatedEnvelope(new { orderId });
    }

    [HasPermission("SpareReplacement.Create")]
    [HttpPost("{id:guid}/replace")]
    public async Task<IActionResult> Replace(Guid id, [FromBody] ReplaceRequest request, CancellationToken ct)
        => CreatedEnvelope(new { replacementId = await _spares.ReplaceAsync(id, request, ct) });

    [HasPermission("SpareReplacement.Create")]
    [HttpPost("{id:guid}/loan-spare")]
    public async Task<IActionResult> LoanSpare(Guid id, [FromBody] LoanSpareRequest request, CancellationToken ct)
        => CreatedEnvelope(new { loanId = await _spares.LoanAsync(id, request, ct) });

    // ── Parts & timeline ──────────────────────────────────────────────
    [HasPermission("DeviceRepair.View")]
    [HttpGet("{id:guid}/parts")]
    public async Task<IActionResult> Parts(Guid id, CancellationToken ct)
        => OkEnvelope(await _devices.ListPartsAsync(id, ct));

    [HasPermission("DeviceRepair.Edit")]
    [HttpPost("{id:guid}/parts")]
    public async Task<IActionResult> AddPart(Guid id, [FromBody] UpsertPartRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _devices.AddPartAsync(id, request, ct) });

    [HasPermission("DeviceRepair.Edit")]
    [HttpDelete("{id:guid}/parts/{partId:guid}")]
    public async Task<IActionResult> DeletePart(Guid id, Guid partId, CancellationToken ct)
    {
        await _devices.DeletePartAsync(id, partId, ct);
        return OkEnvelope(new { partId });
    }

    [HasPermission("DeviceRepair.View")]
    [HttpGet("{id:guid}/timeline")]
    public async Task<IActionResult> Timeline(Guid id, CancellationToken ct)
        => OkEnvelope(await _devices.TimelineAsync(id, ct));
}

public sealed record OutsourceDeviceRequest(Guid VendorId, DateOnly? OutsourcingDate, DateOnly? ExpectedShipDate,
    DateOnly? ExpectedCompletionDate, decimal? Cost, string? LogisticsMethod, string? TrackingNo,
    string? FaultDescription, string? Note, bool SendImmediately);
