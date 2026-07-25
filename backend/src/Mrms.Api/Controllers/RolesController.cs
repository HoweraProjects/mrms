using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.Identity.Roles;

namespace Mrms.Api.Controllers;

[Route("api/roles")]
public sealed class RolesController : ApiControllerBase
{
    private readonly RoleService _service;
    public RolesController(RoleService service) => _service = service;

    [HasPermission("PermissionMgmt.View")]
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
        => OkEnvelope(await _service.ListRolesAsync(ct));

    [HasPermission("PermissionMgmt.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _service.GetAsync(id, ct));
}

[Route("api/permissions")]
public sealed class PermissionsController : ApiControllerBase
{
    private readonly RoleService _service;
    public PermissionsController(RoleService service) => _service = service;

    [HasPermission("PermissionMgmt.View")]
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
        => OkEnvelope(await _service.ListPermissionsAsync(ct));
}
