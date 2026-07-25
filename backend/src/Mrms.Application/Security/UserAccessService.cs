using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Domain.Enums;

namespace Mrms.Application.Security;

/// <summary>A user's resolved authorization: role codes, permission codes and broadest data scope.</summary>
public sealed record UserAccess(
    IReadOnlyList<string> Roles,
    IReadOnlyList<string> Permissions,
    DataScope DataScope);

/// <summary>Resolves effective authorization for a user from the persisted role/permission grants.</summary>
public class UserAccessService
{
    private readonly IAppDbContext _db;

    public UserAccessService(IAppDbContext db) => _db = db;

    public async Task<UserAccess> ResolveAsync(Guid userId, CancellationToken ct = default)
    {
        var roleIds = await _db.UserRoles
            .Where(ur => ur.UserId == userId)
            .Select(ur => ur.RoleId)
            .ToListAsync(ct);

        if (roleIds.Count == 0)
            return new UserAccess(Array.Empty<string>(), Array.Empty<string>(), DataScope.Self);

        var roles = await _db.Roles
            .Where(r => roleIds.Contains(r.Id) && !r.IsDeleted)
            .Select(r => new { r.Id, r.Code, r.DataScope })
            .ToListAsync(ct);

        var roleCodes = roles.Select(r => r.Code).OrderBy(c => c).ToList();
        var scope = roles.Count == 0 ? DataScope.Self : roles.Max(r => r.DataScope);

        var permissions = await _db.RolePermissions
            .Where(rp => roleIds.Contains(rp.RoleId))
            .Join(_db.Permissions.Where(p => !p.IsDeleted), rp => rp.PermissionId, p => p.Id, (rp, p) => p.Code)
            .Distinct()
            .OrderBy(c => c)
            .ToListAsync(ct);

        return new UserAccess(roleCodes, permissions, scope);
    }
}
