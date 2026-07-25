using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.Common;
using Mrms.Application.MasterData.Products;

namespace Mrms.Api.Controllers;

[Route("api/products")]
public sealed class ProductsController : ApiControllerBase
{
    private readonly ProductService _service;
    public ProductsController(ProductService service) => _service = service;

    [HasPermission("MasterData.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] PageRequest page, CancellationToken ct)
        => PagedEnvelope(await _service.ListAsync(page, ct));

    [HasPermission("MasterData.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _service.GetAsync(id, ct));

    [HasPermission("MasterData.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateProductRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _service.CreateAsync(request, ct) });

    [HasPermission("MasterData.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateProductRequest request, CancellationToken ct)
    {
        await _service.UpdateAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("MasterData.Delete")]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await _service.DeleteAsync(id, ct);
        return OkEnvelope(new { id });
    }
}
