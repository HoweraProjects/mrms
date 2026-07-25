using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.Common;
using Mrms.Application.MasterData.Customers;

namespace Mrms.Api.Controllers;

[Route("api/customers")]
public sealed class CustomersController : ApiControllerBase
{
    private readonly CustomerService _service;
    public CustomersController(CustomerService service) => _service = service;

    [HasPermission("CustomerContract.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] PageRequest page, CancellationToken ct)
        => PagedEnvelope(await _service.ListAsync(page, ct));

    [HasPermission("CustomerContract.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _service.GetAsync(id, ct));

    [HasPermission("CustomerContract.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateCustomerRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _service.CreateAsync(request, ct) });

    [HasPermission("CustomerContract.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateCustomerRequest request, CancellationToken ct)
    {
        await _service.UpdateAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("CustomerContract.Delete")]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await _service.DeleteAsync(id, ct);
        return OkEnvelope(new { id });
    }
}
