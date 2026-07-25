using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Domain.Enums;

namespace Mrms.Application.Security;

/// <summary>
/// Row-level data-scope filtering (SRS §4.2). The effective scope is the broadest across the caller's
/// roles (resolved into the JWT). Filters are applied to repair-case/device/dashboard queries.
/// </summary>
public class ScopeService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _current;

    public ScopeService(IAppDbContext db, ICurrentUser current)
    {
        _db = db;
        _current = current;
    }

    public sealed record ScopeContext(DataScope Scope, Guid? EmployeeId, IReadOnlyList<Guid> DepartmentEmployeeIds, IReadOnlyList<Guid> OwnedCustomerIds);

    public async Task<ScopeContext> ResolveAsync(CancellationToken ct = default)
    {
        var scope = _current.DataScope;
        Guid? employeeId = null;
        var deptEmployees = new List<Guid>();
        var ownedCustomers = new List<Guid>();

        if (scope == DataScope.All)
            return new ScopeContext(scope, null, deptEmployees, ownedCustomers);

        if (_current.UserId is { } userId)
        {
            var user = await _db.Users.AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new { u.EmployeeId, u.DepartmentId })
                .FirstOrDefaultAsync(ct);
            employeeId = user?.EmployeeId;

            if (scope is DataScope.Department or DataScope.AssignedDepartments && user?.DepartmentId is { } deptId)
            {
                deptEmployees = await _db.Employees.AsNoTracking()
                    .Where(e => e.DepartmentId == deptId)
                    .Select(e => e.Id)
                    .ToListAsync(ct);
            }

            if (scope == DataScope.AssignedCustomers && employeeId is { } emp)
            {
                ownedCustomers = await _db.Customers.AsNoTracking()
                    .Where(c => c.OwnerEmployeeId == emp)
                    .Select(c => c.Id)
                    .ToListAsync(ct);
            }
        }

        return new ScopeContext(scope, employeeId, deptEmployees, ownedCustomers);
    }

    /// <summary>Applies the scope to a repair-case query.</summary>
    public IQueryable<Domain.Repair.RepairCase> Filter(IQueryable<Domain.Repair.RepairCase> query, ScopeContext scope)
        => scope.Scope switch
        {
            DataScope.All => query,
            DataScope.AssignedCustomers => query.Where(c => scope.OwnedCustomerIds.Contains(c.CustomerId)),
            DataScope.Department or DataScope.AssignedDepartments => query.Where(c =>
                scope.DepartmentEmployeeIds.Contains(c.AcceptedByEmployeeId) ||
                c.Devices.Any(d => d.RepairEmployeeId != null && scope.DepartmentEmployeeIds.Contains(d.RepairEmployeeId.Value))),
            _ => query.Where(c =>
                (scope.EmployeeId != null && c.AcceptedByEmployeeId == scope.EmployeeId) ||
                c.Devices.Any(d => d.RepairEmployeeId == scope.EmployeeId)),
        };

    /// <summary>Applies the scope to a device query.</summary>
    public IQueryable<Domain.Repair.RepairCaseDevice> Filter(IQueryable<Domain.Repair.RepairCaseDevice> query, ScopeContext scope)
        => scope.Scope switch
        {
            DataScope.All => query,
            DataScope.AssignedCustomers => query.Where(d => scope.OwnedCustomerIds.Contains(d.RepairCase!.CustomerId)),
            DataScope.Department or DataScope.AssignedDepartments => query.Where(d =>
                (d.RepairEmployeeId != null && scope.DepartmentEmployeeIds.Contains(d.RepairEmployeeId.Value)) ||
                scope.DepartmentEmployeeIds.Contains(d.RepairCase!.AcceptedByEmployeeId)),
            _ => query.Where(d =>
                d.RepairEmployeeId == scope.EmployeeId ||
                (scope.EmployeeId != null && d.RepairCase!.AcceptedByEmployeeId == scope.EmployeeId)),
        };
}
