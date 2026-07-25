using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Identity.Users;
using Mrms.Domain.Identity;

namespace Mrms.Application.Identity.Employees;

public sealed record EmployeeDto(Guid Id, string Code, string Name, Guid? DepartmentId, string? DepartmentName,
    string? Title, string? Email, string? Phone, bool IsActive, int Version);
public sealed record CreateEmployeeRequest(string Code, string Name, Guid? DepartmentId, string? Title, string? Email, string? Phone);
public sealed record UpdateEmployeeRequest(string Name, Guid? DepartmentId, string? Title, string? Email, string? Phone, bool IsActive, int Version);

public class EmployeeService
{
    private readonly IAppDbContext _db;
    public EmployeeService(IAppDbContext db) => _db = db;

    public async Task<PagedResult<EmployeeDto>> ListAsync(PageRequest page, CancellationToken ct = default)
    {
        var query = _db.Employees.AsNoTracking().Where(e => !e.IsDeleted);
        if (!string.IsNullOrWhiteSpace(page.Search))
        {
            var s = page.Search.Trim();
            query = query.Where(e => e.Code.Contains(s) || e.Name.Contains(s));
        }
        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(e => e.Code).Skip(page.Skip).Take(page.PageSize)
            .Select(e => new EmployeeDto(e.Id, e.Code, e.Name, e.DepartmentId,
                e.Department != null ? e.Department.Name : null, e.Title, e.Email, e.Phone, e.IsActive, e.Version))
            .ToListAsync(ct);
        return new PagedResult<EmployeeDto>(items, page.Page, page.PageSize, total);
    }

    public async Task<EmployeeDto> GetAsync(Guid id, CancellationToken ct = default)
        => await _db.Employees.AsNoTracking().Where(e => e.Id == id && !e.IsDeleted)
               .Select(e => new EmployeeDto(e.Id, e.Code, e.Name, e.DepartmentId,
                   e.Department != null ? e.Department.Name : null, e.Title, e.Email, e.Phone, e.IsActive, e.Version))
               .FirstOrDefaultAsync(ct)
           ?? throw AppException.NotFound("找不到員工");

    public async Task<Guid> CreateAsync(CreateEmployeeRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Code)) throw AppException.Validation("員工代碼為必填");
        if (await _db.Employees.AnyAsync(e => e.Code == request.Code && !e.IsDeleted, ct))
            throw AppException.Conflict("員工代碼已存在", ErrorCodes.Duplicate);
        var emp = new Employee
        {
            Code = request.Code.Trim(), Name = request.Name.Trim(), DepartmentId = request.DepartmentId,
            Title = request.Title, Email = request.Email, Phone = request.Phone,
        };
        _db.Employees.Add(emp);
        await _db.SaveChangesAsync(ct);
        return emp.Id;
    }

    public async Task UpdateAsync(Guid id, UpdateEmployeeRequest request, CancellationToken ct = default)
    {
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == id && !e.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到員工");
        UserService.EnsureVersion(emp.Version, request.Version);
        emp.Name = request.Name.Trim();
        emp.DepartmentId = request.DepartmentId;
        emp.Title = request.Title;
        emp.Email = request.Email;
        emp.Phone = request.Phone;
        emp.IsActive = request.IsActive;
        await _db.SaveChangesAsync(ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == id && !e.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到員工");
        emp.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
    }
}
