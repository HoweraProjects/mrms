using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Domain.Identity;

namespace Mrms.Application.Identity.Users;

public class UserService
{
    private readonly IAppDbContext _db;
    private readonly IPasswordHasher _hasher;

    public UserService(IAppDbContext db, IPasswordHasher hasher)
    {
        _db = db;
        _hasher = hasher;
    }

    public async Task<PagedResult<UserListItemDto>> ListAsync(PageRequest page, CancellationToken ct = default)
    {
        var query = _db.Users.AsNoTracking().Where(u => !u.IsDeleted);
        if (!string.IsNullOrWhiteSpace(page.Search))
        {
            var s = page.Search.Trim();
            query = query.Where(u => u.Username.Contains(s) || u.DisplayName.Contains(s));
        }

        var total = await query.CountAsync(ct);
        var users = await query
            .OrderBy(u => u.Username)
            .Skip(page.Skip).Take(page.PageSize)
            .Select(u => new
            {
                u.Id, u.Username, u.DisplayName, u.Email, u.IsActive, u.MustChangePassword,
                u.DepartmentId, DepartmentName = u.Department != null ? u.Department.Name : null, u.LastLoginAt,
            })
            .ToListAsync(ct);

        var ids = users.Select(u => u.Id).ToList();
        var roleMap = await _db.UserRoles.AsNoTracking()
            .Where(ur => ids.Contains(ur.UserId))
            .Select(ur => new { ur.UserId, RoleCode = ur.Role!.Code })
            .ToListAsync(ct);

        var items = users.Select(u => new UserListItemDto(
            u.Id, u.Username, u.DisplayName, u.Email, u.IsActive, u.MustChangePassword,
            u.DepartmentId, u.DepartmentName,
            roleMap.Where(r => r.UserId == u.Id).Select(r => r.RoleCode).OrderBy(c => c).ToList(),
            u.LastLoginAt)).ToList();

        return new PagedResult<UserListItemDto>(items, page.Page, page.PageSize, total);
    }

    public async Task<UserListItemDto> GetAsync(Guid id, CancellationToken ct = default)
    {
        var result = await ListOne(id, ct);
        return result ?? throw AppException.NotFound("找不到使用者");
    }

    public async Task<Guid> CreateAsync(CreateUserRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Username))
            throw AppException.Validation("帳號為必填");
        if ((request.Password?.Length ?? 0) < 8)
            throw AppException.Validation("密碼至少需 8 碼");

        if (await _db.Users.AnyAsync(u => u.Username == request.Username && !u.IsDeleted, ct))
            throw AppException.Conflict("帳號已存在", ErrorCodes.Duplicate);

        var user = new User
        {
            Username = request.Username.Trim(),
            PasswordHash = _hasher.Hash(request.Password!),
            DisplayName = string.IsNullOrWhiteSpace(request.DisplayName) ? request.Username.Trim() : request.DisplayName.Trim(),
            Email = request.Email,
            DepartmentId = request.DepartmentId,
            EmployeeId = request.EmployeeId,
            MustChangePassword = true,
            IsActive = true,
        };
        _db.Users.Add(user);

        if (request.RoleIds is { Count: > 0 })
            await AddRolesAsync(user.Id, request.RoleIds, ct);

        await _db.SaveChangesAsync(ct);
        return user.Id;
    }

    public async Task UpdateAsync(Guid id, UpdateUserRequest request, CancellationToken ct = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到使用者");
        EnsureVersion(user.Version, request.Version);

        user.DisplayName = request.DisplayName.Trim();
        user.Email = request.Email;
        user.DepartmentId = request.DepartmentId;
        user.EmployeeId = request.EmployeeId;
        user.IsActive = request.IsActive;
        await _db.SaveChangesAsync(ct);
    }

    public async Task DeactivateAsync(Guid id, CancellationToken ct = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到使用者");
        user.IsActive = false;
        await _db.SaveChangesAsync(ct);
    }

    public async Task AssignRolesAsync(Guid id, AssignRolesRequest request, CancellationToken ct = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && !u.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到使用者");

        var existing = await _db.UserRoles.Where(ur => ur.UserId == user.Id).ToListAsync(ct);
        _db.UserRoles.RemoveRange(existing);
        await AddRolesAsync(user.Id, request.RoleIds, ct);
        await _db.SaveChangesAsync(ct);
    }

    private async Task AddRolesAsync(Guid userId, IReadOnlyList<Guid> roleIds, CancellationToken ct)
    {
        var valid = await _db.Roles.Where(r => roleIds.Contains(r.Id) && !r.IsDeleted).Select(r => r.Id).ToListAsync(ct);
        foreach (var roleId in valid.Distinct())
            _db.UserRoles.Add(new UserRole { UserId = userId, RoleId = roleId });
    }

    private async Task<UserListItemDto?> ListOne(Guid id, CancellationToken ct)
    {
        var u = await _db.Users.AsNoTracking()
            .Where(x => x.Id == id && !x.IsDeleted)
            .Select(x => new
            {
                x.Id, x.Username, x.DisplayName, x.Email, x.IsActive, x.MustChangePassword,
                x.DepartmentId, DepartmentName = x.Department != null ? x.Department.Name : null, x.LastLoginAt,
            })
            .FirstOrDefaultAsync(ct);
        if (u is null) return null;

        var roles = await _db.UserRoles.AsNoTracking()
            .Where(ur => ur.UserId == id).Select(ur => ur.Role!.Code).OrderBy(c => c).ToListAsync(ct);

        return new UserListItemDto(u.Id, u.Username, u.DisplayName, u.Email, u.IsActive, u.MustChangePassword,
            u.DepartmentId, u.DepartmentName, roles, u.LastLoginAt);
    }

    internal static void EnsureVersion(int actual, int expected)
    {
        if (actual != expected)
            throw new AppException(409, ErrorCodes.ConcurrencyConflict, "資料已被其他人修改，請重新載入");
    }
}
