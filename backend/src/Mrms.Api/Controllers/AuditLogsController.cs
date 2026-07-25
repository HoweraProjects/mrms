using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.Auditing;

namespace Mrms.Api.Controllers;

[Route("api/audit-logs")]
public sealed class AuditLogsController : ApiControllerBase
{
    private readonly AuditQueryService _service;
    public AuditLogsController(AuditQueryService service) => _service = service;

    [HasPermission("AuditLog.View")]
    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? search = null,
        [FromQuery] string? module = null,
        [FromQuery] string? entityType = null,
        [FromQuery] string? action = null,
        [FromQuery] DateTimeOffset? dateFrom = null,
        [FromQuery] DateTimeOffset? dateTo = null,
        CancellationToken ct = default)
    {
        var filter = new AuditLogFilter
        {
            Page = page, PageSize = pageSize, Search = search,
            Module = module, EntityType = entityType, Action = action,
            From = dateFrom, To = dateTo,
        };
        return PagedEnvelope(await _service.ListAsync(filter, ct));
    }
}
