using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Notifications;
using Mrms.Application.Security;
using Mrms.Domain.Enums;
using Mrms.Domain.InventorySpare;
using Mrms.Domain.Repair;

namespace Mrms.Application.Repair;

public sealed record CaseSummaryDto(int Total, int Completed, int Repairing, int Overdue, int Outsourced,
    int DirectReplacement, int SpareLoaned, int AwaitingReturn, int Delivered, int Cancelled, int WaitingCustomer);

public sealed record CaseListItemDto(Guid Id, string RepairReceiptNo, DateOnly ReceivedDate, Guid CustomerId,
    string CustomerName, string ProjectNo, bool IsUrgent, string CaseStatus, decimal TotalGrossAmount,
    CaseSummaryDto Summary, int Version, DateTimeOffset CreatedAt);

public sealed record CaseDeviceDto(Guid Id, int LineNo, Guid? ProductId, string? ProductName, Guid? DeviceId,
    string SerialNumber, DateOnly? EstimatedCompletionDate, DateOnly? ActualCompletionDate,
    DateTimeOffset? RepairStartedAt, DateTimeOffset? RepairCompletedAt, Guid? RepairEmployeeId,
    string? RepairEmployeeName, decimal RepairHours, string RepairStatus, string? RepairSubStatus,
    string RepairMethod, string? FailureCause, string? RepairAction, string? RepairResult, string? TestResult,
    string? Note, bool IsOverdue, bool DirectReplacement, bool SpareProvided, bool AwaitingParts,
    bool AwaitingVendorReturn, bool Returned, int Version,
    Guid RepairCaseId, string? RepairReceiptNo, string? CustomerName);

public sealed record CaseDetailDto(Guid Id, string RepairReceiptNo, DateOnly ReceivedDate, Guid CustomerId,
    string CustomerName, string ProjectNo, Guid AcceptedByEmployeeId, string? AcceptedByName,
    Guid? TechnicalReceivedBy, DateTimeOffset? TechnicalReceivedAt, bool IsUrgent, Guid? ContractId,
    string? ContractNo, decimal TotalNetAmount, decimal TotalTaxAmount, decimal TotalGrossAmount,
    string Currency, string CaseStatus, string? Remarks, string? CancelReason, CaseSummaryDto Summary,
    IReadOnlyList<CaseDeviceDto> Devices, int Version);

public sealed record CreateCaseRequest(Guid CustomerId, string ProjectNo, DateOnly? ReceivedDate, bool IsUrgent,
    Guid? AcceptedByEmployeeId, Guid? ContractId, string? Remarks, int? DeviceCount);

public sealed record UpdateCaseRequest(string ProjectNo, DateOnly ReceivedDate, bool IsUrgent, Guid? ContractId,
    string? Remarks, int Version);

public sealed record CancelRequest(string Reason);
public sealed record DeliverRequest(IReadOnlyList<Guid>? DeviceIds, string? Recipient, string? Method, string? Note);
public sealed record GenerateDevicesRequest(int Count);

public sealed class CaseFilter : PageRequest
{
    public string? Status { get; set; }
    public Guid? CustomerId { get; set; }
    public bool? Overdue { get; set; }
    public bool? Urgent { get; set; }
}

/// <summary>Repair-case lifecycle: create/draft/edit, submit, technical receive (AR-001),
/// device generation (FR-DEV-001/002), delivery, cancel, and the AR-010 rollup.</summary>
public class RepairCaseService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _current;
    private readonly IClock _clock;
    private readonly ISequenceService _seq;
    private readonly ScopeService _scope;
    private readonly NotificationService _notifications;
    private readonly ActivityWriter _activity;

    public RepairCaseService(IAppDbContext db, ICurrentUser current, IClock clock, ISequenceService seq,
        ScopeService scope, NotificationService notifications, ActivityWriter activity)
    {
        _db = db;
        _current = current;
        _clock = clock;
        _seq = seq;
        _scope = scope;
        _notifications = notifications;
        _activity = activity;
    }

    // ── Queries ───────────────────────────────────────────────────────
    public async Task<PagedResult<CaseListItemDto>> ListAsync(CaseFilter filter, CancellationToken ct = default)
    {
        var scope = await _scope.ResolveAsync(ct);
        var query = _scope.Filter(_db.RepairCases.AsNoTracking(), scope);

        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var s = filter.Search.Trim();
            var ns = SerialNumber.Normalize(s);
            query = query.Where(c => c.RepairReceiptNo.Contains(s) || c.ProjectNo.Contains(s)
                || c.Customer!.Name.Contains(s)
                || c.Devices.Any(d => d.NormalizedSerialNumber.Contains(ns)));
        }
        if (!string.IsNullOrWhiteSpace(filter.Status) && Enum.TryParse<CaseStatus>(filter.Status, true, out var st))
            query = query.Where(c => c.CaseStatus == st);
        if (filter.CustomerId is { } cid) query = query.Where(c => c.CustomerId == cid);
        if (filter.Urgent is { } urgent) query = query.Where(c => c.IsUrgent == urgent);

        var today = Today();
        if (filter.Overdue == true)
            query = query.Where(c => c.Devices.Any(d =>
                d.EstimatedCompletionDate != null && d.EstimatedCompletionDate < today
                && d.RepairStatus != DeviceRepairStatus.Completed
                && d.RepairStatus != DeviceRepairStatus.Delivered
                && d.RepairStatus != DeviceRepairStatus.Cancelled));

        var total = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(c => c.CreatedAt)
            .Skip(filter.Skip).Take(filter.PageSize)
            .Select(c => new
            {
                c.Id, c.RepairReceiptNo, c.ReceivedDate, c.CustomerId, CustomerName = c.Customer!.Name,
                c.ProjectNo, c.IsUrgent, c.CaseStatus, c.TotalGrossAmount, c.Version, c.CreatedAt,
                Devices = c.Devices.Select(d => new
                {
                    d.RepairStatus, d.EstimatedCompletionDate, d.DirectReplacement, d.SpareProvided, d.Returned,
                }).ToList(),
            })
            .ToListAsync(ct);

        var items = rows.Select(c => new CaseListItemDto(
            c.Id, c.RepairReceiptNo, c.ReceivedDate, c.CustomerId, c.CustomerName, c.ProjectNo, c.IsUrgent,
            c.CaseStatus.ToString(), c.TotalGrossAmount,
            Summarize(c.Devices.Select(d => (d.RepairStatus, d.EstimatedCompletionDate, d.DirectReplacement, d.SpareProvided, d.Returned)), today),
            c.Version, c.CreatedAt)).ToList();

        return new PagedResult<CaseListItemDto>(items, filter.Page, filter.PageSize, total);
    }

    public async Task<CaseDetailDto> GetAsync(Guid id, CancellationToken ct = default)
    {
        var scope = await _scope.ResolveAsync(ct);
        var c = await _scope.Filter(_db.RepairCases.AsNoTracking(), scope)
            .Include(x => x.Customer)
            .Include(x => x.Contract)
            .Include(x => x.AcceptedByEmployee)
            .Include(x => x.Devices.OrderBy(d => d.LineNo)).ThenInclude(d => d.Product)
            .Include(x => x.Devices).ThenInclude(d => d.RepairEmployee)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw AppException.NotFound("找不到送修案件");

        var today = Today();
        var devices = c.Devices.Select(d => ToDeviceDto(d, today, c.RepairReceiptNo, c.Customer!.Name)).ToList();
        var summary = Summarize(c.Devices.Select(d =>
            (d.RepairStatus, d.EstimatedCompletionDate, d.DirectReplacement, d.SpareProvided, d.Returned)), today);

        return new CaseDetailDto(c.Id, c.RepairReceiptNo, c.ReceivedDate, c.CustomerId, c.Customer!.Name,
            c.ProjectNo, c.AcceptedByEmployeeId, c.AcceptedByEmployee?.Name, c.TechnicalReceivedBy,
            c.TechnicalReceivedAt, c.IsUrgent, c.ContractId, c.Contract?.ContractNo, c.TotalNetAmount,
            c.TotalTaxAmount, c.TotalGrossAmount, c.Currency, c.CaseStatus.ToString(), c.Remarks, c.CancelReason,
            summary, devices, c.Version);
    }

    // ── Commands ──────────────────────────────────────────────────────
    public async Task<Guid> CreateAsync(CreateCaseRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.ProjectNo)) throw AppException.Validation("案號為必填");
        if (!await _db.Customers.AnyAsync(x => x.Id == request.CustomerId, ct))
            throw AppException.Validation("客戶不存在");

        var receivedDate = request.ReceivedDate ?? Today();
        var acceptedBy = request.AcceptedByEmployeeId ?? await CurrentEmployeeIdAsync(ct)
            ?? throw AppException.Validation("無法判定受理人：目前帳號未關聯員工，請指定受理人");

        var contractId = request.ContractId ?? await ActiveContractIdAsync(request.CustomerId, receivedDate, ct);

        var seq = await _seq.NextAsync($"repaircase:{receivedDate:yyyyMMdd}", ct);
        var repairCase = new RepairCase
        {
            RepairReceiptNo = $"RC-{receivedDate:yyyyMMdd}-{seq:0000}",
            ReceivedDate = receivedDate,
            CustomerId = request.CustomerId,
            ProjectNo = request.ProjectNo.Trim(),
            AcceptedByEmployeeId = acceptedBy,
            IsUrgent = request.IsUrgent,
            ContractId = contractId,
            Remarks = request.Remarks,
            CaseStatus = CaseStatus.Draft,
        };
        _db.RepairCases.Add(repairCase);

        // FR-DEV-001/002 + AC-001: exactly the requested number of rows — never a fixed five.
        var count = Math.Clamp(request.DeviceCount ?? 0, 0, 500);
        for (var i = 1; i <= count; i++)
            _db.RepairCaseDevices.Add(NewDeviceRow(repairCase.Id, i));

        _activity.Write("RepairCase", repairCase.Id, "CREATED", $"建立送修案件 {repairCase.RepairReceiptNo}（{count} 台設備）");
        await _db.SaveChangesAsync(ct);
        return repairCase.Id;
    }

    public async Task UpdateAsync(Guid id, UpdateCaseRequest request, CancellationToken ct = default)
    {
        var c = await RequireCaseAsync(id, ct);
        Identity.Users.UserService.EnsureVersion(c.Version, request.Version);
        if (c.CaseStatus is CaseStatus.Delivered or CaseStatus.Cancelled)
            throw AppException.Business("已交件或已取消的案件不可修改");

        c.ProjectNo = request.ProjectNo.Trim();
        c.ReceivedDate = request.ReceivedDate;
        c.IsUrgent = request.IsUrgent;
        c.ContractId = request.ContractId;
        c.Remarks = request.Remarks;
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>Draft → Submitted (FR-CASE-001 正式送出).</summary>
    public async Task SubmitAsync(Guid id, CancellationToken ct = default)
    {
        var c = await RequireCaseAsync(id, ct);
        if (c.CaseStatus != CaseStatus.Draft)
            throw AppException.Business("僅草稿案件可送出");
        var deviceCount = await _db.RepairCaseDevices.CountAsync(d => d.RepairCaseId == id, ct);
        if (deviceCount == 0)
            throw AppException.Business("案件至少需一台設備才可送出");

        c.CaseStatus = CaseStatus.Submitted;
        _activity.Write("RepairCase", c.Id, "SUBMITTED", $"送修案件 {c.RepairReceiptNo} 正式送出");
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>技術點收 (AR-001): records receiver + time, case → Received, devices → RECEIVED.</summary>
    public async Task TechnicalReceiveAsync(Guid id, CancellationToken ct = default)
    {
        DeviceWorkflow.RequireRole(_current, new[] { RoleCodes.TechReceiver, RoleCodes.TechManager });
        var c = await RequireCaseAsync(id, ct);
        if (c.CaseStatus is not (CaseStatus.Submitted or CaseStatus.Draft))
            throw AppException.Business("案件狀態不允許點收");

        c.TechnicalReceivedBy = _current.UserId;
        c.TechnicalReceivedAt = _clock.UtcNow;
        c.CaseStatus = CaseStatus.Received;

        var devices = await _db.RepairCaseDevices
            .Where(d => d.RepairCaseId == id && d.RepairStatus == DeviceRepairStatus.PendingReceipt)
            .ToListAsync(ct);
        foreach (var d in devices)
        {
            d.RepairStatus = DeviceRepairStatus.Received;
            _activity.Write("RepairCaseDevice", d.Id, "RECEIVED", "技術點收：設備進入已收件");
        }

        _activity.Write("RepairCase", c.Id, "TECH_RECEIVED", $"技術點收完成（{devices.Count} 台設備）");
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>Appends N empty device rows (FR-DEV-001; line numbers continue).</summary>
    public async Task<IReadOnlyList<Guid>> GenerateDevicesAsync(Guid id, GenerateDevicesRequest request, CancellationToken ct = default)
    {
        if (request.Count is < 1 or > 500) throw AppException.Validation("設備數量須介於 1 與 500 之間");
        var c = await RequireCaseAsync(id, ct);
        if (c.CaseStatus is CaseStatus.Delivered or CaseStatus.Cancelled)
            throw AppException.Business("已交件或已取消的案件不可新增設備");

        var maxLine = await _db.RepairCaseDevices.Where(d => d.RepairCaseId == id)
            .Select(d => (int?)d.LineNo).MaxAsync(ct) ?? 0;

        var initial = c.CaseStatus == CaseStatus.Draft
            ? DeviceRepairStatus.PendingReceipt
            : DeviceRepairStatus.Received; // case already received → new rows are received directly

        var ids = new List<Guid>();
        for (var i = 1; i <= request.Count; i++)
        {
            var row = NewDeviceRow(id, maxLine + i, initial);
            _db.RepairCaseDevices.Add(row);
            ids.Add(row.Id);
        }
        _activity.Write("RepairCase", id, "DEVICES_GENERATED", $"新增 {request.Count} 台設備列");
        await _db.SaveChangesAsync(ct);
        await RecomputeRollupAsync(id, ct);
        return ids;
    }

    /// <summary>交付客戶 (§10.3 deliver; WAREHOUSE/SERVICE): COMPLETED devices → DELIVERED + ReturnRecord.</summary>
    public async Task DeliverAsync(Guid id, DeliverRequest request, CancellationToken ct = default)
    {
        DeviceWorkflow.RequireRole(_current, new[] { RoleCodes.Warehouse, RoleCodes.Service });
        var c = await RequireCaseAsync(id, ct);

        var query = _db.RepairCaseDevices.Where(d => d.RepairCaseId == id
            && d.RepairStatus == DeviceRepairStatus.Completed);
        if (request.DeviceIds is { Count: > 0 })
            query = query.Where(d => request.DeviceIds.Contains(d.Id));
        var devices = await query.ToListAsync(ct);
        if (devices.Count == 0)
            throw AppException.Business("沒有可交付的已完成設備");

        var now = _clock.UtcNow;
        foreach (var d in devices)
        {
            d.RepairStatus = DeviceRepairStatus.Delivered;
            d.Returned = true;
            d.ReturnedAt = now;
            _activity.Write("RepairCaseDevice", d.Id, "DELIVERED", "設備交付客戶");
        }

        _db.ReturnRecords.Add(new ReturnRecord
        {
            RepairCaseId = id,
            ReturnedAt = now,
            Recipient = request.Recipient,
            Method = request.Method,
            Note = request.Note,
            DeviceIdsJson = JsonSerializer.Serialize(devices.Select(d => d.Id)),
        });

        _activity.Write("RepairCase", id, "DELIVERED", $"交付 {devices.Count} 台設備");
        await _db.SaveChangesAsync(ct);
        await RecomputeRollupAsync(id, ct);
    }

    /// <summary>Cancels the whole case (authorized roles; reason required, §10.3).</summary>
    public async Task CancelAsync(Guid id, CancelRequest request, CancellationToken ct = default)
    {
        DeviceWorkflow.RequireRole(_current, DeviceWorkflow.CancelRoles);
        if (string.IsNullOrWhiteSpace(request.Reason)) throw AppException.Validation("必須填寫取消原因");

        var c = await RequireCaseAsync(id, ct);
        if (c.CaseStatus is CaseStatus.Delivered or CaseStatus.Cancelled)
            throw AppException.Business("案件已結案，不可取消");

        var devices = await _db.RepairCaseDevices
            .Where(d => d.RepairCaseId == id
                && d.RepairStatus != DeviceRepairStatus.Delivered
                && d.RepairStatus != DeviceRepairStatus.Cancelled)
            .ToListAsync(ct);
        foreach (var d in devices)
        {
            d.RepairStatus = DeviceRepairStatus.Cancelled;
            d.CancelReason = request.Reason;
            _activity.Write("RepairCaseDevice", d.Id, "CANCELLED", $"取消：{request.Reason}");
        }

        c.CancelReason = request.Reason;
        c.CaseStatus = CaseStatus.Cancelled;
        _activity.Write("RepairCase", id, "CANCELLED", $"案件取消：{request.Reason}");
        await _db.SaveChangesAsync(ct);
    }

    // ── Rollup (AR-010) ───────────────────────────────────────────────
    /// <summary>Recomputes the case status from its devices. Call after any device status change.</summary>
    public async Task RecomputeRollupAsync(Guid caseId, CancellationToken ct = default)
    {
        var c = await _db.RepairCases.FirstOrDefaultAsync(x => x.Id == caseId, ct);
        if (c is null || c.CaseStatus is CaseStatus.Draft or CaseStatus.Submitted or CaseStatus.Cancelled) return;

        var statuses = await _db.RepairCaseDevices
            .Where(d => d.RepairCaseId == caseId)
            .Select(d => d.RepairStatus)
            .ToListAsync(ct);
        if (statuses.Count == 0) return;

        var active = statuses.Where(s => s != DeviceRepairStatus.Cancelled).ToList();
        CaseStatus next;
        if (active.Count == 0)
            next = CaseStatus.Cancelled;
        else if (active.All(s => s == DeviceRepairStatus.Delivered))
            next = CaseStatus.Delivered;
        else if (active.All(s => s is DeviceRepairStatus.Completed or DeviceRepairStatus.Delivered))
            next = CaseStatus.Completed;
        else if (active.Any(s => s is DeviceRepairStatus.Completed or DeviceRepairStatus.Delivered))
            next = CaseStatus.PartiallyCompleted;
        else if (active.Any(s => s is DeviceRepairStatus.Repairing or DeviceRepairStatus.Outsourced or DeviceRepairStatus.WaitingCustomer))
            next = CaseStatus.InProgress;
        else
            next = CaseStatus.Received;

        if (c.CaseStatus != next)
        {
            c.CaseStatus = next;
            await _db.SaveChangesAsync(ct);
        }
    }

    /// <summary>Refreshes case totals from accepted quotation versions (AR-004 客戶接受 → 更新案件含稅總費用).</summary>
    public async Task RefreshTotalsAsync(Guid caseId, CancellationToken ct = default)
    {
        var c = await _db.RepairCases.FirstOrDefaultAsync(x => x.Id == caseId, ct);
        if (c is null) return;

        var accepted = await _db.Quotations.AsNoTracking()
            .Where(q => q.RepairCaseId == caseId && q.Status == QuotationStatus.Accepted)
            .Join(_db.QuotationVersions.AsNoTracking(),
                q => new { QId = q.Id, V = q.CurrentVersionNo },
                v => new { QId = v.QuotationId, V = v.VersionNo },
                (q, v) => new { v.NetAmount, v.TaxAmount, v.GrossAmount })
            .ToListAsync(ct);

        c.TotalNetAmount = accepted.Sum(x => x.NetAmount);
        c.TotalTaxAmount = accepted.Sum(x => x.TaxAmount);
        c.TotalGrossAmount = accepted.Sum(x => x.GrossAmount);
        await _db.SaveChangesAsync(ct);
    }

    // ── Helpers ───────────────────────────────────────────────────────
    internal static RepairCaseDevice NewDeviceRow(Guid caseId, int lineNo,
        DeviceRepairStatus status = DeviceRepairStatus.PendingReceipt) => new()
    {
        RepairCaseId = caseId,
        LineNo = lineNo,
        RepairStatus = status,
    };

    internal async Task<RepairCase> RequireCaseAsync(Guid id, CancellationToken ct)
    {
        var scope = await _scope.ResolveAsync(ct);
        return await _scope.Filter(_db.RepairCases, scope).FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw AppException.NotFound("找不到送修案件");
    }

    internal async Task<Guid?> CurrentEmployeeIdAsync(CancellationToken ct)
    {
        if (_current.UserId is not { } uid) return null;
        return await _db.Users.AsNoTracking().Where(u => u.Id == uid).Select(u => u.EmployeeId).FirstOrDefaultAsync(ct);
    }

    private async Task<Guid?> ActiveContractIdAsync(Guid customerId, DateOnly onDate, CancellationToken ct)
        => await _db.Contracts.AsNoTracking()
            .Where(x => x.CustomerId == customerId && x.Status == ContractStatus.Active
                && (x.StartDate == null || x.StartDate <= onDate)
                && (x.EndDate == null || x.EndDate >= onDate))
            .OrderByDescending(x => x.EndDate)
            .Select(x => (Guid?)x.Id)
            .FirstOrDefaultAsync(ct);

    internal DateOnly Today()
    {
        // Business dates run on Asia/Taipei (SRS front matter).
        var tz = TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei");
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(_clock.UtcNow, tz).DateTime);
    }

    internal static bool IsDeviceOverdue(DeviceRepairStatus status, DateOnly? estimated, DateOnly today)
        => estimated is { } d && d < today
           && status is not (DeviceRepairStatus.Completed or DeviceRepairStatus.Delivered or DeviceRepairStatus.Cancelled);

    internal static CaseSummaryDto Summarize(
        IEnumerable<(DeviceRepairStatus Status, DateOnly? Estimated, bool DirectReplacement, bool SpareProvided, bool Returned)> devices,
        DateOnly today)
    {
        var list = devices.ToList();
        return new CaseSummaryDto(
            Total: list.Count,
            Completed: list.Count(d => d.Status is DeviceRepairStatus.Completed or DeviceRepairStatus.Delivered),
            Repairing: list.Count(d => d.Status is DeviceRepairStatus.Repairing),
            Overdue: list.Count(d => IsDeviceOverdue(d.Status, d.Estimated, today)),
            Outsourced: list.Count(d => d.Status == DeviceRepairStatus.Outsourced),
            DirectReplacement: list.Count(d => d.DirectReplacement),
            SpareLoaned: list.Count(d => d.SpareProvided),
            AwaitingReturn: list.Count(d => d.Status == DeviceRepairStatus.Completed && !d.Returned),
            Delivered: list.Count(d => d.Status == DeviceRepairStatus.Delivered),
            Cancelled: list.Count(d => d.Status == DeviceRepairStatus.Cancelled),
            WaitingCustomer: list.Count(d => d.Status == DeviceRepairStatus.WaitingCustomer));
    }

    internal static CaseDeviceDto ToDeviceDto(RepairCaseDevice d, DateOnly today,
        string? receiptNo = null, string? customerName = null) => new(
        d.Id, d.LineNo, d.ProductId, d.Product?.Name, d.DeviceId, d.SerialNumber,
        d.EstimatedCompletionDate, d.ActualCompletionDate, d.RepairStartedAt, d.RepairCompletedAt,
        d.RepairEmployeeId, d.RepairEmployee?.Name, d.RepairHours, d.RepairStatus.ToString(), d.RepairSubStatus,
        d.RepairMethod.ToString(), d.FailureCause, d.RepairAction, d.RepairResult, d.TestResult, d.Note,
        IsDeviceOverdue(d.RepairStatus, d.EstimatedCompletionDate, today),
        d.DirectReplacement, d.SpareProvided, d.AwaitingParts, d.AwaitingVendorReturn, d.Returned, d.Version,
        d.RepairCaseId,
        receiptNo ?? d.RepairCase?.RepairReceiptNo,
        customerName ?? d.RepairCase?.Customer?.Name);
}
