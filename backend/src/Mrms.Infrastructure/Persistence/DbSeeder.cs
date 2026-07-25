using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Security;
using Mrms.Domain.Enums;
using Mrms.Domain.Identity;
using Mrms.Domain.MasterData;

namespace Mrms.Infrastructure.Persistence;

/// <summary>
/// Idempotent Appendix-J style seed: permission catalogue, 9 system roles, role→permission grants
/// (SRS §4.4), a system department and the bootstrap admin. Safe to run on every startup.
/// </summary>
public class DbSeeder
{
    private readonly MrmsDbContext _db;
    private readonly IPasswordHasher _hasher;
    private readonly SeedOptions _options;

    public DbSeeder(MrmsDbContext db, IPasswordHasher hasher, SeedOptions options)
    {
        _db = db;
        _hasher = hasher;
        _options = options;
    }

    public async Task SeedAsync(CancellationToken ct = default)
    {
        await SeedPermissionsAsync(ct);
        await SeedRolesAsync(ct);
        await SeedRolePermissionsAsync(ct);
        var hqId = await SeedDepartmentAsync(ct);
        await SeedAdminAsync(hqId, ct);
        await SeedSystemParamsAsync(ct);
        if (_options.SeedDemoData)
            await SeedDemoAsync(ct);
        await _db.SaveChangesAsync(ct);
    }

    private async Task SeedPermissionsAsync(CancellationToken ct)
    {
        var existing = await _db.Permissions.Select(p => p.Code).ToListAsync(ct);
        var have = existing.ToHashSet(StringComparer.Ordinal);
        foreach (var p in AccessPolicy.AllPermissions)
        {
            if (have.Contains(p.Code)) continue;
            _db.Permissions.Add(new Permission
            {
                Code = p.Code, Module = p.Module, Action = p.Action, IsSystem = true,
                Description = p.Code,
            });
        }
        await _db.SaveChangesAsync(ct);
    }

    private async Task SeedRolesAsync(CancellationToken ct)
    {
        var existing = await _db.Roles.Select(r => r.Code).ToListAsync(ct);
        var have = existing.ToHashSet(StringComparer.Ordinal);
        foreach (var r in AccessPolicy.Roles)
        {
            if (have.Contains(r.Code)) continue;
            _db.Roles.Add(new Role
            {
                Code = r.Code, Name = r.Name, Description = r.Description, DataScope = r.DataScope, IsSystem = true,
            });
        }
        await _db.SaveChangesAsync(ct);
    }

    private async Task SeedRolePermissionsAsync(CancellationToken ct)
    {
        var roles = await _db.Roles.ToDictionaryAsync(r => r.Code, r => r.Id, ct);
        var perms = await _db.Permissions.ToDictionaryAsync(p => p.Code, p => p.Id, ct);
        var existing = await _db.RolePermissions
            .Select(rp => new { rp.RoleId, rp.PermissionId }).ToListAsync(ct);
        var have = existing.Select(e => (e.RoleId, e.PermissionId)).ToHashSet();

        foreach (var (roleCode, grantedCodes) in AccessPolicy.RoleGrants)
        {
            if (!roles.TryGetValue(roleCode, out var roleId)) continue;
            foreach (var code in grantedCodes)
            {
                if (!perms.TryGetValue(code, out var permId)) continue;
                if (have.Contains((roleId, permId))) continue;
                _db.RolePermissions.Add(new RolePermission
                {
                    RoleId = roleId, PermissionId = permId, IsSystemSeed = true,
                });
            }
        }
        await _db.SaveChangesAsync(ct);
    }

    private async Task<Guid> SeedDepartmentAsync(CancellationToken ct)
    {
        var hq = await _db.Departments.FirstOrDefaultAsync(d => d.Code == "HQ", ct);
        if (hq is null)
        {
            hq = new Department { Code = "HQ", Name = "總公司", IsSystem = true, IsActive = true };
            _db.Departments.Add(hq);
            await _db.SaveChangesAsync(ct);
        }
        return hq.Id;
    }

    private async Task SeedAdminAsync(Guid departmentId, CancellationToken ct)
    {
        var existing = await _db.Users.FirstOrDefaultAsync(u => u.Username == _options.AdminUsername, ct);
        if (existing is not null) return; // never reset an existing admin

        if (string.IsNullOrWhiteSpace(_options.AdminPassword))
            throw new InvalidOperationException(
                "Seed:AdminPassword (INIT_ADMIN_PASSWORD) 未設定，無法建立初始管理員帳號。");

        var admin = new User
        {
            Username = _options.AdminUsername,
            DisplayName = _options.AdminDisplayName,
            Email = _options.AdminEmail,
            PasswordHash = _hasher.Hash(_options.AdminPassword),
            DepartmentId = departmentId,
            MustChangePassword = true,
            IsActive = true,
        };
        _db.Users.Add(admin);
        await _db.SaveChangesAsync(ct);

        var sysAdminRoleId = await _db.Roles.Where(r => r.Code == RoleCodes.SysAdmin).Select(r => r.Id).FirstAsync(ct);
        _db.UserRoles.Add(new UserRole { UserId = admin.Id, RoleId = sysAdminRoleId });
        await _db.SaveChangesAsync(ct);
    }

    private async Task SeedSystemParamsAsync(CancellationToken ct)
    {
        var defaults = new (string Key, string Value, string Description)[]
        {
            (Domain.SystemConfig.ParamKeys.TaxRate, "0.05", "報價營業稅率（§12.4）"),
            (Domain.SystemConfig.ParamKeys.AttachmentMaxMb, "20", "附件大小上限 MB（§16.4）"),
            (Domain.SystemConfig.ParamKeys.ContractExpiryNoticeDays, "30", "合約到期前提醒天數（AR-008）"),
            (Domain.SystemConfig.ParamKeys.SpareLoanDueDays, "30", "備品借出預設歸還天數"),
            (Domain.SystemConfig.ParamKeys.DueSoonDays, "3", "即將到期天數（§15.2）"),
        };
        var existing = (await _db.SystemParams.Select(p => p.Key).ToListAsync(ct)).ToHashSet();
        foreach (var (key, value, description) in defaults)
        {
            if (existing.Contains(key)) continue;
            _db.SystemParams.Add(new Domain.SystemConfig.SystemParam { Key = key, Value = value, Description = description });
        }
        await _db.SaveChangesAsync(ct);
    }

    private async Task SeedDemoAsync(CancellationToken ct)
    {
        if (!await _db.Customers.AnyAsync(ct))
        {
            _db.Customers.Add(new Customer { Code = "C0001", Name = "示範客戶股份有限公司", IsActive = true });
        }
        if (!await _db.Products.AnyAsync(ct))
        {
            _db.Products.Add(new Product { Code = "P0001", Name = "示範產品", Model = "DEMO-100", IsActive = true });
        }
        if (!await _db.OutsourcingVendors.AnyAsync(ct))
        {
            _db.OutsourcingVendors.Add(new Domain.Outsourcing.OutsourcingVendor
            {
                Code = "V0001", Name = "示範委外廠商", ContactPerson = "王先生", Phone = "02-12345678", IsActive = true,
            });
        }
        await _db.SaveChangesAsync(ct);
    }
}
