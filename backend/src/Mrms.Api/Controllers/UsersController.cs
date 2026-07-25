using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.Common;
using Mrms.Application.Identity.Users;

namespace Mrms.Api.Controllers;

[Route("api/users")]
public sealed class UsersController : ApiControllerBase
{
    private readonly UserService _users;
    public UsersController(UserService users) => _users = users;

    [HasPermission("PermissionMgmt.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] PageRequest page, CancellationToken ct)
        => PagedEnvelope(await _users.ListAsync(page, ct));

    [HasPermission("PermissionMgmt.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _users.GetAsync(id, ct));

    [HasPermission("PermissionMgmt.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateUserRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _users.CreateAsync(request, ct) });

    [HasPermission("PermissionMgmt.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateUserRequest request, CancellationToken ct)
    {
        await _users.UpdateAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("PermissionMgmt.Delete")]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Deactivate(Guid id, CancellationToken ct)
    {
        await _users.DeactivateAsync(id, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("PermissionMgmt.Edit")]
    [HttpPut("{id:guid}/roles")]
    public async Task<IActionResult> AssignRoles(Guid id, [FromBody] AssignRolesRequest request, CancellationToken ct)
    {
        await _users.AssignRolesAsync(id, request, ct);
        return OkEnvelope(new { id });
    }
}
