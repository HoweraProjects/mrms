using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Repair;
using Mrms.Application.Security;
using Mrms.Domain.Enums;

namespace Mrms.Application.Dashboard;

public sealed record DashboardCardsDto(
    int Repairing, int Overdue, int CompletedThisMonth, int PendingQuotation, int WaitingCustomer,
    int Outsourcing, int ContractsExpiring, int SpareLoansOpen, int CompletedAwaitingDelivery);

public sealed record TodoDto(
    int MyDevices, int DueWithin3Days, int Overdue, int MissingRepairResult, int QuotesWaitingCustomer,
    int OutsourcingAwaitingReturn, int SpareLoansOverdue, int ContractsExpiring);

public sealed record KpiDto(
    int CompletedCount, double AvgRepairDays, double AvgRepairHours, double OverdueRate, int OutsourcingCount,
    decimal OutsourcingCost, decimal QuotationTotal, int ReplacementCount,
    IReadOnlyList<KpiByPersonDto> ByEmployee);

public sealed record KpiByPersonDto(Guid EmployeeId, string EmployeeName, int CompletedCount);

/// <summary>Dashboard cards / personal todo / KPI (§15), all filtered by the caller's data scope.</summary>
public class DashboardService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _current;
    private readonly IClock _clock;
    private readonly ScopeService _scope;
    private readonly RepairCaseService _cases;

    public DashboardService(IAppDbContext db, ICurrentUser current, IClock clock, ScopeService scope, RepairCaseService cases)
    {
        _db = db;
        _current = current;
        _clock = clock;
        _scope = scope;
        _cases = cases;
    }

    public async Task<DashboardCardsDto> CardsAsync(CancellationToken ct = default)
    {
        var scope = await _scope.ResolveAsync(ct);
        var devices = _scope.Filter(_db.RepairCaseDevices.AsNoTracking(), scope);
        var today = _cases.Today();
        var monthStart = new DateOnly(today.Year, today.Month, 1);

        var repairing = await devices.CountAsync(d => d.RepairStatus == DeviceRepairStatus.Repairing, ct);
        var overdue = await devices.CountAsync(d => d.EstimatedCompletionDate != null && d.EstimatedCompletionDate < today
            && d.RepairStatus != DeviceRepairStatus.Completed && d.RepairStatus != DeviceRepairStatus.Delivered
            && d.RepairStatus != DeviceRepairStatus.Cancelled, ct);
        var completedThisMonth = await devices.CountAsync(d => d.ActualCompletionDate != null
            && d.ActualCompletionDate >= monthStart && d.ActualCompletionDate <= today, ct);
        var waitingCustomer = await devices.CountAsync(d => d.RepairStatus == DeviceRepairStatus.WaitingCustomer, ct);
        var outsourcing = await devices.CountAsync(d => d.RepairStatus == DeviceRepairStatus.Outsourced, ct);
        var awaitingDelivery = await devices.CountAsync(d => d.RepairStatus == DeviceRepairStatus.Completed && !d.Returned, ct);

        var pendingQuotation = await _db.Quotations.AsNoTracking()
            .CountAsync(q => q.Status == QuotationStatus.Draft, ct);
        var horizon = today.AddDays(30);
        var contractsExpiring = await _db.Contracts.AsNoTracking().CountAsync(c =>
            c.Status == ContractStatus.Active && c.EndDate != null && c.EndDate >= today && c.EndDate <= horizon, ct);
        var spareLoansOpen = await _db.SpareDeviceLoans.AsNoTracking().CountAsync(l => l.ReturnedAt == null, ct);

        return new DashboardCardsDto(repairing, overdue, completedThisMonth, pendingQuotation, waitingCustomer,
            outsourcing, contractsExpiring, spareLoansOpen, awaitingDelivery);
    }

    public async Task<TodoDto> TodoAsync(CancellationToken ct = default)
    {
        var scope = await _scope.ResolveAsync(ct);
        var today = _cases.Today();
        var soon = today.AddDays(3);
        var employeeId = scope.EmployeeId;

        var mine = _db.RepairCaseDevices.AsNoTracking()
            .Where(d => employeeId != null && d.RepairEmployeeId == employeeId);
        var active = mine.Where(d => d.RepairStatus != DeviceRepairStatus.Completed
            && d.RepairStatus != DeviceRepairStatus.Delivered && d.RepairStatus != DeviceRepairStatus.Cancelled);

        var myDevices = await active.CountAsync(ct);
        var dueSoon = await active.CountAsync(d => d.EstimatedCompletionDate != null
            && d.EstimatedCompletionDate >= today && d.EstimatedCompletionDate <= soon, ct);
        var overdue = await active.CountAsync(d => d.EstimatedCompletionDate != null && d.EstimatedCompletionDate < today, ct);
        var missingResult = await mine.CountAsync(d => d.RepairStatus == DeviceRepairStatus.Repairing
            && (d.RepairResult == null || d.RepairResult == string.Empty), ct);

        var quotesWaiting = await _db.Quotations.AsNoTracking()
            .CountAsync(q => q.Status == QuotationStatus.WaitingCustomer, ct);
        var outsourcingAwaiting = await _db.OutsourcingOrders.AsNoTracking().CountAsync(o =>
            o.Status == OutsourcingStatus.Sent || o.Status == OutsourcingStatus.VendorRepairing
            || o.Status == OutsourcingStatus.WaitingReturn, ct);
        var spareOverdue = await _db.SpareDeviceLoans.AsNoTracking().CountAsync(l =>
            l.ReturnedAt == null && l.DueDate != null && l.DueDate < today, ct);
        var horizon = today.AddDays(30);
        var contractsExpiring = await _db.Contracts.AsNoTracking().CountAsync(c =>
            c.Status == ContractStatus.Active && c.EndDate != null && c.EndDate >= today && c.EndDate <= horizon, ct);

        return new TodoDto(myDevices, dueSoon, overdue, missingResult, quotesWaiting, outsourcingAwaiting,
            spareOverdue, contractsExpiring);
    }

    public async Task<KpiDto> KpiAsync(DateOnly? from, DateOnly? to, CancellationToken ct = default)
    {
        var scope = await _scope.ResolveAsync(ct);
        var today = _cases.Today();
        var start = from ?? new DateOnly(today.Year, today.Month, 1);
        var end = to ?? today;

        var devices = _scope.Filter(_db.RepairCaseDevices.AsNoTracking(), scope);
        var completed = await devices
            .Where(d => d.ActualCompletionDate != null && d.ActualCompletionDate >= start && d.ActualCompletionDate <= end)
            .Select(d => new
            {
                d.RepairEmployeeId, d.ActualCompletionDate, d.RepairHours,
                ReceivedDate = d.RepairCase!.ReceivedDate, d.EstimatedCompletionDate,
            })
            .ToListAsync(ct);

        var completedCount = completed.Count;
        var avgDays = completedCount == 0 ? 0
            : completed.Average(d => (d.ActualCompletionDate!.Value.DayNumber - d.ReceivedDate.DayNumber));
        var avgHours = completedCount == 0 ? 0 : (double)completed.Average(d => d.RepairHours);
        var overdueCompleted = completed.Count(d => d.EstimatedCompletionDate is { } est && d.ActualCompletionDate > est);
        var overdueRate = completedCount == 0 ? 0 : (double)overdueCompleted / completedCount;

        var outsourcing = await _db.OutsourcingOrders.AsNoTracking()
            .Where(o => o.OutsourcingDate != null && o.OutsourcingDate >= start && o.OutsourcingDate <= end
                && o.Status != OutsourcingStatus.Cancelled)
            .Select(o => new { o.Cost })
            .ToListAsync(ct);

        // Date-range bounds as timestamps (DateOnly conversions are not SQL-translatable).
        var startAt = new DateTimeOffset(start.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var endAt = new DateTimeOffset(end.ToDateTime(TimeOnly.MaxValue), TimeSpan.Zero);

        var quotationTotal = await _db.Quotations.AsNoTracking()
            .Where(q => q.Status == QuotationStatus.Accepted && q.AcceptedAt != null
                && q.AcceptedAt >= startAt && q.AcceptedAt <= endAt)
            .Join(_db.QuotationVersions.AsNoTracking(),
                q => new { QId = q.Id, V = q.CurrentVersionNo },
                v => new { QId = v.QuotationId, V = v.VersionNo },
                (q, v) => (decimal?)v.GrossAmount)
            .SumAsync(ct) ?? 0;

        var replacementCount = await _db.ReplacementRecords.AsNoTracking()
            .CountAsync(r => r.ReplacedAt >= startAt && r.ReplacedAt <= endAt, ct);

        var byEmployeeIds = completed.Where(d => d.RepairEmployeeId != null)
            .GroupBy(d => d.RepairEmployeeId!.Value)
            .Select(g => new { EmployeeId = g.Key, Count = g.Count() })
            .ToList();
        var employeeNames = await _db.Employees.AsNoTracking()
            .Where(e => byEmployeeIds.Select(x => x.EmployeeId).Contains(e.Id))
            .Select(e => new { e.Id, e.Name })
            .ToListAsync(ct);
        var byEmployee = byEmployeeIds
            .Select(x => new KpiByPersonDto(x.EmployeeId,
                employeeNames.FirstOrDefault(e => e.Id == x.EmployeeId)?.Name ?? "-", x.Count))
            .OrderByDescending(x => x.CompletedCount)
            .ToList();

        return new KpiDto(completedCount, Math.Round(avgDays, 2), Math.Round(avgHours, 2),
            Math.Round(overdueRate, 4), outsourcing.Count, outsourcing.Sum(o => o.Cost ?? 0),
            quotationTotal, replacementCount, byEmployee);
    }
}
