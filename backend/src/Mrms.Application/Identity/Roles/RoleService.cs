using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;

namespace Mrms.Application.Identity.Roles;

public sealed record RoleDto(Guid Id, string Code, string Name, string? Description, string DataScope, bool IsSystem,
    IReadOnlyList<string> Permissions);
public sealed record PermissionDto(Guid Id, string Code, string Module, string Action, string? Description);

/// <summary>Read-only role/permission catalogue for Sprint 1 (grant editing arrives with PermissionMgmt).</summary>
public class RoleService
{
    private readonly IAppDbContext _db;
    public RoleService(IAppDbContext db) => _db = db;

    public async Task<IReadOnlyList<RoleDto>> ListRolesAsync(CancellationToken ct = default)
    {
        var roles = await _db.Roles.AsNoTracking().Where(r => !r.IsDeleted).OrderBy(r => r.Code).ToListAsync(ct);
        var grants = await _db.RolePermissions.AsNoTracking()
            .Select(rp => new { rp.RoleId, Code = rp.Permission!.Code })
            .ToListAsync(ct);

        return roles.Select(r => new RoleDto(
            r.Id, r.Code, r.Name, r.Description, r.DataScope.ToString(), r.IsSystem,
            grants.Where(g => g.RoleId == r.Id).Select(g => g.Code).OrderBy(c => c).ToList())).ToList();
    }

    public async Task<RoleDto> GetAsync(Guid id, CancellationToken ct = default)
    {
        var r = await _db.Roles.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id && !x.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到角色");
        var perms = await _db.RolePermissions.AsNoTracking()
            .Where(rp => rp.RoleId == id).Select(rp => rp.Permission!.Code).OrderBy(c => c).ToListAsync(ct);
        return new RoleDto(r.Id, r.Code, r.Name, r.Description, r.DataScope.ToString(), r.IsSystem, perms);
    }

    public async Task<IReadOnlyList<PermissionDto>> ListPermissionsAsync(CancellationToken ct = default)
        => await _db.Permissions.AsNoTracking().Where(p => !p.IsDeleted).OrderBy(p => p.Code)
            .Select(p => new PermissionDto(p.Id, p.Code, p.Module.ToString(), p.Action.ToString(), p.Description))
            .ToListAsync(ct);
}
