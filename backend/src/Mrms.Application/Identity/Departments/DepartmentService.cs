using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Domain.Identity;

namespace Mrms.Application.Identity.Departments;

public sealed record DepartmentDto(Guid Id, string Code, string Name, Guid? ParentId, string? ParentName, bool IsActive, bool IsSystem, int Version);
public sealed record CreateDepartmentRequest(string Code, string Name, Guid? ParentId);
public sealed record UpdateDepartmentRequest(string Name, Guid? ParentId, bool IsActive, int Version);

public class DepartmentService
{
    private readonly IAppDbContext _db;
    public DepartmentService(IAppDbContext db) => _db = db;

    public async Task<PagedResult<DepartmentDto>> ListAsync(PageRequest page, CancellationToken ct = default)
    {
        var query = _db.Departments.AsNoTracking().Where(d => !d.IsDeleted);
        if (!string.IsNullOrWhiteSpace(page.Search))
        {
            var s = page.Search.Trim();
            query = query.Where(d => d.Code.Contains(s) || d.Name.Contains(s));
        }
        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(d => d.Code).Skip(page.Skip).Take(page.PageSize)
            .Select(d => new DepartmentDto(d.Id, d.Code, d.Name, d.ParentId,
                d.Parent != null ? d.Parent.Name : null, d.IsActive, d.IsSystem, d.Version))
            .ToListAsync(ct);
        return new PagedResult<DepartmentDto>(items, page.Page, page.PageSize, total);
    }

    public async Task<DepartmentDto> GetAsync(Guid id, CancellationToken ct = default)
        => await _db.Departments.AsNoTracking().Where(d => d.Id == id && !d.IsDeleted)
               .Select(d => new DepartmentDto(d.Id, d.Code, d.Name, d.ParentId,
                   d.Parent != null ? d.Parent.Name : null, d.IsActive, d.IsSystem, d.Version))
               .FirstOrDefaultAsync(ct)
           ?? throw AppException.NotFound("找不到部門");

    public async Task<Guid> CreateAsync(CreateDepartmentRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Code)) throw AppException.Validation("部門代碼為必填");
        if (await _db.Departments.AnyAsync(d => d.Code == request.Code && !d.IsDeleted, ct))
            throw AppException.Conflict("部門代碼已存在", ErrorCodes.Duplicate);

        var dept = new Department { Code = request.Code.Trim(), Name = request.Name.Trim(), ParentId = request.ParentId };
        _db.Departments.Add(dept);
        await _db.SaveChangesAsync(ct);
        return dept.Id;
    }

    public async Task UpdateAsync(Guid id, UpdateDepartmentRequest request, CancellationToken ct = default)
    {
        var dept = await _db.Departments.FirstOrDefaultAsync(d => d.Id == id && !d.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到部門");
        Users.UserService.EnsureVersion(dept.Version, request.Version);
        if (request.ParentId == id) throw AppException.Validation("部門不可設定自己為上層");
        dept.Name = request.Name.Trim();
        dept.ParentId = request.ParentId;
        dept.IsActive = request.IsActive;
        await _db.SaveChangesAsync(ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var dept = await _db.Departments.FirstOrDefaultAsync(d => d.Id == id && !d.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到部門");
        if (dept.IsSystem) throw AppException.Business("系統部門不可刪除");
        if (await _db.Departments.AnyAsync(d => d.ParentId == id && !d.IsDeleted, ct))
            throw AppException.Business("此部門仍有子部門，無法刪除");
        dept.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
    }
}
