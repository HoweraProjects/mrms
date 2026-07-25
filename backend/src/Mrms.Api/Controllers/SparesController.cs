using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.Common;
using Mrms.Application.InventorySpare;

namespace Mrms.Api.Controllers;

[Route("api/spare-devices")]
public sealed class SpareDevicesController : ApiControllerBase
{
    private readonly SpareService _service;
    public SpareDevicesController(SpareService service) => _service = service;

    [HasPermission("SpareReplacement.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] SpareFilter filter, CancellationToken ct)
        => PagedEnvelope(await _service.ListAsync(filter, ct));

    [HasPermission("SpareReplacement.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] UpsertSpareRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _service.CreateAsync(request, ct) });

    [HasPermission("SpareReplacement.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpsertSpareRequest request, CancellationToken ct)
    {
        await _service.UpdateAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("SpareReplacement.Edit")]
    [HttpPost("{id:guid}/adjust")]
    public async Task<IActionResult> Adjust(Guid id, [FromBody] AdjustSpareRequest request, CancellationToken ct)
    {
        await _service.AdjustAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("SpareReplacement.View")]
    [HttpGet("{id:guid}/movements")]
    public async Task<IActionResult> Movements(Guid id, CancellationToken ct)
        => OkEnvelope(await _service.MovementsAsync(id, ct));
}

[Route("api/spare-loans")]
public sealed class SpareLoansController : ApiControllerBase
{
    private readonly SpareService _service;
    public SpareLoansController(SpareService service) => _service = service;

    [HasPermission("SpareReplacement.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] PageRequest page, [FromQuery] bool openOnly = false, CancellationToken ct = default)
        => PagedEnvelope(await _service.ListLoansAsync(page, openOnly, ct));

    [HasPermission("SpareReplacement.Edit")]
    [HttpPost("{id:guid}/return")]
    public async Task<IActionResult> Return(Guid id, [FromBody] ReturnLoanRequest request, CancellationToken ct)
    {
        await _service.ReturnLoanAsync(id, request, ct);
        return OkEnvelope(new { id });
    }
}
