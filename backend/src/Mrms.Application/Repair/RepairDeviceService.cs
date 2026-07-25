using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Notifications;
using Mrms.Application.Security;
using Mrms.Domain.Auditing;
using Mrms.Domain.Enums;
using Mrms.Domain.Repair;

namespace Mrms.Application.Repair;

public sealed record ScanRequest(Guid RepairCaseId, string SerialNumber);

public sealed record ScanResultDto(Guid DeviceRowId, int LineNo, string SerialNumber, bool MasterFound,
    Guid? DeviceId, Guid? ProductId, string? ProductName, string? CustomerName, DateOnly? WarrantyEnd,
    bool UnderWarranty, string? ContractNo, IReadOnlyList<string> Warnings);

/// <summary>Batch update: only fields flagged in <see cref="ApplyFields"/> are written (FR-DEV-006 / AC-003).</summary>
public sealed record BatchUpdateRequest(
    IReadOnlyList<Guid> DeviceIds,
    IReadOnlyList<string> ApplyFields,
    Guid? ProductId,
    DateOnly? EstimatedCompletionDate,
    Guid? RepairEmployeeId,
    string? RepairStatus,
    string? RepairMethod,
    string? FailureCause,
    string? RepairAction,
    string? RepairResult,
    string? TestResult,
    string? Note);

public sealed record BatchItemResult(Guid DeviceId, bool Success, string? Error);

public sealed record UpdateDeviceRequest(Guid? ProductId, Guid? DeviceId, string? SerialNumber,
    DateOnly? EstimatedCompletionDate, Guid? RepairEmployeeId, decimal? RepairHours, string? RepairMethod,
    string? RepairSubStatus, string? FailureCause, string? RepairAction, string? RepairResult, string? TestResult,
    string? Note, bool? AwaitingParts, int Version);

public sealed record CompleteDeviceRequest(DateOnly ActualCompletionDate, Guid RepairEmployeeId,
    string FailureCause, string RepairAction, string RepairResult, string TestResult, decimal? RepairHours);

public sealed record PartDto(Guid Id, string Name, string? PartNo, decimal Quantity, decimal? UnitPrice, string? Note, int Version);
public sealed record UpsertPartRequest(string Name, string? PartNo, decimal Quantity, decimal? UnitPrice, string? Note);

public sealed class DeviceFilter : PageRequest
{
    public string? Status { get; set; }
    public Guid? RepairEmployeeId { get; set; }
    public Guid? CustomerId { get; set; }
    public bool? Overdue { get; set; }
}

/// <summary>Device-level operations: scan intake, batch fill, repair detail edits, transitions, parts, timeline.</summary>
public class RepairDeviceService
{
    private static readonly HashSet<string> BatchableFields = new(StringComparer.OrdinalIgnoreCase)
    {
        "productId", "estimatedCompletionDate", "repairEmployeeId", "repairStatus", "repairMethod",
        "failureCause", "repairAction", "repairResult", "testResult", "note",
    };

    private readonly IAppDbContext _db;
    private readonly ICurrentUser _current;
    private readonly IClock _clock;
    private readonly ScopeService _scope;
    private readonly RepairCaseService _cases;
    private readonly NotificationService _notifications;
    private readonly ActivityWriter _activity;

    public RepairDeviceService(IAppDbContext db, ICurrentUser current, IClock clock, ScopeService scope,
        RepairCaseService cases, NotificationService notifications, ActivityWriter activity)
    {
        _db = db;
        _current = current;
        _clock = clock;
        _scope = scope;
        _cases = cases;
        _notifications = notifications;
        _activity = activity;
    }

    // ── List / detail ─────────────────────────────────────────────────
    public async Task<PagedResult<CaseDeviceDto>> ListAsync(DeviceFilter filter, CancellationToken ct = default)
    {
        var scope = await _scope.ResolveAsync(ct);
        var query = _scope.Filter(_db.RepairCaseDevices.AsNoTracking(), scope);

        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var ns = SerialNumber.Normalize(filter.Search);
            query = query.Where(d => d.NormalizedSerialNumber.Contains(ns)
                || d.RepairCase!.RepairReceiptNo.Contains(filter.Search.Trim()));
        }
        if (!string.IsNullOrWhiteSpace(filter.Status) && Enum.TryParse<DeviceRepairStatus>(filter.Status, true, out var st))
            query = query.Where(d => d.RepairStatus == st);
        if (filter.RepairEmployeeId is { } emp) query = query.Where(d => d.RepairEmployeeId == emp);
        if (filter.CustomerId is { } cid) query = query.Where(d => d.RepairCase!.CustomerId == cid);

        var today = _cases.Today();
        if (filter.Overdue == true)
            query = query.Where(d => d.EstimatedCompletionDate != null && d.EstimatedCompletionDate < today
                && d.RepairStatus != DeviceRepairStatus.Completed
                && d.RepairStatus != DeviceRepairStatus.Delivered
                && d.RepairStatus != DeviceRepairStatus.Cancelled);

        var total = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(d => d.CreatedAt)
            .Skip(filter.Skip).Take(filter.PageSize)
            .Include(d => d.Product)
            .Include(d => d.RepairEmployee)
            .Include(d => d.RepairCase)!.ThenInclude(c => c!.Customer)
            .ToListAsync(ct);

        var items = rows.Select(d => RepairCaseService.ToDeviceDto(d, today)).ToList();
        return new PagedResult<CaseDeviceDto>(items, filter.Page, filter.PageSize, total);
    }

    public async Task<CaseDeviceDto> GetAsync(Guid id, CancellationToken ct = default)
    {
        var d = await RequireDeviceAsync(id, ct, track: false);
        return RepairCaseService.ToDeviceDto(d, _cases.Today());
    }

    // ── Scan intake (FR-SCAN-001/002, AR-005) ─────────────────────────
    public async Task<ScanResultDto> ScanAsync(ScanRequest request, CancellationToken ct = default)
    {
        var display = SerialNumber.Display(request.SerialNumber);
        var normalized = SerialNumber.Normalize(request.SerialNumber);
        if (normalized.Length == 0) throw AppException.Validation("序號不可為空");

        var repairCase = await _cases.RequireCaseAsync(request.RepairCaseId, ct);
        if (repairCase.CaseStatus is CaseStatus.Delivered or CaseStatus.Cancelled)
            throw AppException.Business("案件已結案，不可再新增設備");

        // 2) duplicate inside this case
        if (await _db.RepairCaseDevices.AnyAsync(d =>
                d.RepairCaseId == request.RepairCaseId && d.NormalizedSerialNumber == normalized, ct))
            throw AppException.Conflict($"此序號已存在於本案件：{display}", "DUPLICATE_SERIAL_IN_CASE");

        var warnings = new List<string>();

        // 3) duplicate in another open case (§7.6)
        var openElsewhere = await _db.RepairCaseDevices.AsNoTracking()
            .Where(d => d.NormalizedSerialNumber == normalized
                && d.RepairCaseId != request.RepairCaseId
                && d.RepairStatus != DeviceRepairStatus.Delivered
                && d.RepairStatus != DeviceRepairStatus.Cancelled)
            .Select(d => d.RepairCase!.RepairReceiptNo)
            .FirstOrDefaultAsync(ct);
        if (openElsewhere is not null)
            throw AppException.Conflict($"此序號仍在未結案案件 {openElsewhere} 中", "DUPLICATE_OPEN_SERIAL");

        // 4) device-master lookup + 5) auto-fill (AC-004)
        var master = await _db.Devices.AsNoTracking()
            .Include(x => x.Product)
            .Include(x => x.Customer)
            .FirstOrDefaultAsync(x => x.NormalizedSerialNumber == normalized, ct);

        if (master is { CustomerId: not null } && master.CustomerId != repairCase.CustomerId)
            warnings.Add($"設備主檔登記客戶為 {master.Customer?.Name}，與案件客戶不同");

        var today = _cases.Today();
        var underWarranty = master?.WarrantyEnd is { } we && we >= today;

        string? contractNo = null;
        if (repairCase.ContractId is { } contractId)
            contractNo = await _db.Contracts.AsNoTracking().Where(x => x.Id == contractId)
                .Select(x => x.ContractNo).FirstOrDefaultAsync(ct);

        var maxLine = await _db.RepairCaseDevices.Where(d => d.RepairCaseId == request.RepairCaseId)
            .Select(d => (int?)d.LineNo).MaxAsync(ct) ?? 0;

        var row = RepairCaseService.NewDeviceRow(request.RepairCaseId, maxLine + 1,
            repairCase.CaseStatus == CaseStatus.Draft ? DeviceRepairStatus.PendingReceipt : DeviceRepairStatus.Received);
        row.SerialNumber = display;
        row.NormalizedSerialNumber = normalized;
        row.DeviceId = master?.Id;
        row.ProductId = master?.ProductId;
        _db.RepairCaseDevices.Add(row);

        // 8) audit + timeline
        _db.AuditLogs.Add(new AuditLog
        {
            OccurredAt = _clock.UtcNow,
            UserId = _current.UserId,
            Username = _current.Username,
            Module = "Repair",
            EntityType = "RepairCaseDevice",
            EntityId = row.Id.ToString(),
            Action = "SCAN",
            AfterValue = $"{{\"serial\":\"{normalized}\",\"masterFound\":{(master is null ? "false" : "true")}}}",
            Result = "SUCCESS",
        });
        _activity.Write("RepairCaseDevice", row.Id, "SCANNED", $"掃描新增序號 {display}");
        await _db.SaveChangesAsync(ct);

        return new ScanResultDto(row.Id, row.LineNo, display, master is not null, master?.Id, master?.ProductId,
            master?.Product?.Name, master?.Customer?.Name, master?.WarrantyEnd, underWarranty, contractNo, warnings);
    }

    // ── Batch update (FR-DEV-004/005/006, AC-003, §20.1 partial success) ──
    public async Task<IReadOnlyList<BatchItemResult>> BatchUpdateAsync(BatchUpdateRequest request, CancellationToken ct = default)
    {
        if (request.DeviceIds.Count == 0) throw AppException.Validation("未選取任何設備");
        var apply = request.ApplyFields.Where(f => BatchableFields.Contains(f)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        if (apply.Count == 0) throw AppException.Validation("未勾選任何套用欄位");
        if (request.ApplyFields.Any(f => f.Equals("serialNumber", StringComparison.OrdinalIgnoreCase)))
            throw AppException.Validation("卡片序號不可批次帶入（FR-DEV-005）");

        var scope = await _scope.ResolveAsync(ct);
        var devices = await _scope.Filter(_db.RepairCaseDevices, scope)
            .Where(d => request.DeviceIds.Contains(d.Id))
            .ToListAsync(ct);
        var found = devices.ToDictionary(d => d.Id);

        var batchId = Guid.NewGuid();
        var results = new List<BatchItemResult>();
        foreach (var id in request.DeviceIds)
        {
            if (!found.TryGetValue(id, out var d))
            {
                results.Add(new BatchItemResult(id, false, "找不到設備或超出資料範圍"));
                continue;
            }
            if (DeviceWorkflow.IsTerminal(d.RepairStatus))
            {
                results.Add(new BatchItemResult(id, false, "設備已交件或已取消，不可批次修改"));
                continue;
            }

            try
            {
                if (apply.Contains("productId")) d.ProductId = request.ProductId;
                if (apply.Contains("estimatedCompletionDate")) d.EstimatedCompletionDate = request.EstimatedCompletionDate;
                if (apply.Contains("repairEmployeeId"))
                {
                    var previous = d.RepairEmployeeId;
                    d.RepairEmployeeId = request.RepairEmployeeId;
                    if (request.RepairEmployeeId is { } newEmp && previous != newEmp)
                        await NotifyAssignmentAsync(d, newEmp, ct);
                }
                if (apply.Contains("repairMethod") && request.RepairMethod is { } method)
                    d.RepairMethod = Enum.Parse<RepairMethod>(method, true);
                if (apply.Contains("repairStatus") && request.RepairStatus is { } statusName)
                    ApplyBatchStatus(d, Enum.Parse<DeviceRepairStatus>(statusName, true));
                if (apply.Contains("failureCause")) d.FailureCause = request.FailureCause;
                if (apply.Contains("repairAction")) d.RepairAction = request.RepairAction;
                if (apply.Contains("repairResult")) d.RepairResult = request.RepairResult;
                if (apply.Contains("testResult")) d.TestResult = request.TestResult;
                if (apply.Contains("note")) d.Note = request.Note;
                results.Add(new BatchItemResult(id, true, null));
            }
            catch (AppException ex)
            {
                results.Add(new BatchItemResult(id, false, ex.Message));
            }
        }

        _db.AuditLogs.Add(new AuditLog
        {
            OccurredAt = _clock.UtcNow,
            UserId = _current.UserId,
            Username = _current.Username,
            Module = "Repair",
            EntityType = "RepairCaseDevice",
            Action = "BATCH_UPDATE",
            BatchId = batchId,
            AfterValue = $"{{\"fields\":[{string.Join(',', apply.Select(f => $"\"{f}\""))}],\"count\":{results.Count(r => r.Success)}}}",
            Result = results.All(r => r.Success) ? "SUCCESS" : "PARTIAL",
        });
        await _db.SaveChangesAsync(ct);

        foreach (var caseId in devices.Select(d => d.RepairCaseId).Distinct())
            await _cases.RecomputeRollupAsync(caseId, ct);
        return results;
    }

    /// <summary>Batch status changes may only move along legal manual edges (§26.4: OUTSOURCED /
    /// WAITING_CUSTOMER are event-driven and cannot be hand-picked).</summary>
    private void ApplyBatchStatus(RepairCaseDevice d, DeviceRepairStatus target)
    {
        if (target is DeviceRepairStatus.Outsourced or DeviceRepairStatus.WaitingCustomer)
            throw AppException.Business("委外中／待客戶確認須由委外單或報價事件觸發，不可手動選擇");
        if (target == d.RepairStatus) return;

        var evt = (d.RepairStatus, target) switch
        {
            (DeviceRepairStatus.Received, DeviceRepairStatus.Repairing) => DeviceWorkflow.Events.StartRepair,
            (DeviceRepairStatus.Repairing, DeviceRepairStatus.Completed) => DeviceWorkflow.Events.Complete,
            (DeviceRepairStatus.Completed, DeviceRepairStatus.Delivered) => DeviceWorkflow.Events.Deliver,
            _ => throw new AppException(409, "STATE_TRANSITION_INVALID", $"不允許 {d.RepairStatus} → {target} 的批次狀態變更"),
        };
        var transition = DeviceWorkflow.Require(d.RepairStatus, evt);
        DeviceWorkflow.RequireRole(_current, transition.Roles);
        if (evt == DeviceWorkflow.Events.Complete)
            ValidateCompletion(d);
        TransitionCore(d, transition, null);
    }

    // ── Single-device edits & transitions ─────────────────────────────
    public async Task UpdateAsync(Guid id, UpdateDeviceRequest request, CancellationToken ct = default)
    {
        var d = await RequireDeviceAsync(id, ct, track: true);
        Identity.Users.UserService.EnsureVersion(d.Version, request.Version);
        if (DeviceWorkflow.IsTerminal(d.RepairStatus) && !_current.Roles.Contains(RoleCodes.SysAdmin)
            && !_current.Roles.Contains(RoleCodes.TechManager))
            throw AppException.Business("已交件設備僅主管可修改核心維修資料（§10.4.5）");

        if (request.SerialNumber is { } serial)
        {
            var normalized = SerialNumber.Normalize(serial);
            if (normalized != d.NormalizedSerialNumber)
            {
                if (normalized.Length > 0 && await _db.RepairCaseDevices.AnyAsync(x =>
                        x.RepairCaseId == d.RepairCaseId && x.Id != d.Id && x.NormalizedSerialNumber == normalized, ct))
                    throw AppException.Conflict("此序號已存在於本案件", "DUPLICATE_SERIAL_IN_CASE");
                d.SerialNumber = SerialNumber.Display(serial);
                d.NormalizedSerialNumber = normalized;
                d.DeviceId = request.DeviceId ?? await _db.Devices.AsNoTracking()
                    .Where(x => x.NormalizedSerialNumber == normalized).Select(x => (Guid?)x.Id).FirstOrDefaultAsync(ct);
            }
        }

        if (request.ProductId is not null) d.ProductId = request.ProductId;
        if (request.EstimatedCompletionDate is not null) d.EstimatedCompletionDate = request.EstimatedCompletionDate;
        if (request.RepairEmployeeId is { } emp && emp != d.RepairEmployeeId)
        {
            d.RepairEmployeeId = emp;
            await NotifyAssignmentAsync(d, emp, ct);
        }
        if (request.RepairHours is { } hours) d.RepairHours = hours;
        if (request.RepairMethod is { } method) d.RepairMethod = Enum.Parse<RepairMethod>(method, true);
        if (request.RepairSubStatus is not null) d.RepairSubStatus = request.RepairSubStatus;
        if (request.FailureCause is not null) d.FailureCause = request.FailureCause;
        if (request.RepairAction is not null) d.RepairAction = request.RepairAction;
        if (request.RepairResult is not null) d.RepairResult = request.RepairResult;
        if (request.TestResult is not null) d.TestResult = request.TestResult;
        if (request.Note is not null) d.Note = request.Note;
        if (request.AwaitingParts is { } awaiting) d.AwaitingParts = awaiting;

        await _db.SaveChangesAsync(ct);
    }

    /// <summary>開始內部維修 (§10.3 RECEIVED → REPAIRING).</summary>
    public async Task StartRepairAsync(Guid id, CancellationToken ct = default)
    {
        var d = await RequireDeviceAsync(id, ct, track: true);
        var t = DeviceWorkflow.Require(d.RepairStatus, DeviceWorkflow.Events.StartRepair);
        DeviceWorkflow.RequireRole(_current, t.Roles);

        d.RepairStartedAt ??= _clock.UtcNow;
        d.RepairMethod = RepairMethod.Internal;
        if (d.RepairEmployeeId is null && await _cases.CurrentEmployeeIdAsync(ct) is { } selfEmp)
            d.RepairEmployeeId = selfEmp;
        TransitionCore(d, t, "開始內部維修");
        await _db.SaveChangesAsync(ct);
        await _cases.RecomputeRollupAsync(d.RepairCaseId, ct);
    }

    /// <summary>完修確認 (§10.3 REPAIRING → COMPLETED) with §11 required completion fields.</summary>
    public async Task CompleteAsync(Guid id, CompleteDeviceRequest request, CancellationToken ct = default)
    {
        var d = await RequireDeviceAsync(id, ct, track: true);
        var t = DeviceWorkflow.Require(d.RepairStatus, DeviceWorkflow.Events.Complete);
        DeviceWorkflow.RequireRole(_current, t.Roles);

        d.ActualCompletionDate = request.ActualCompletionDate;
        d.RepairEmployeeId = request.RepairEmployeeId;
        d.FailureCause = request.FailureCause;
        d.RepairAction = request.RepairAction;
        d.RepairResult = request.RepairResult;
        d.TestResult = request.TestResult;
        if (request.RepairHours is { } hours) d.RepairHours = hours;
        ValidateCompletion(d);

        d.RepairCompletedAt = _clock.UtcNow;
        d.IsOverdue = false;
        TransitionCore(d, t, "完修確認");

        // 完修待交付 + 備品歸還待辦 (AR-007.5)
        var caseInfo = await _db.RepairCases.AsNoTracking().Where(c => c.Id == d.RepairCaseId)
            .Select(c => new { c.RepairReceiptNo, c.AcceptedByEmployeeId }).FirstAsync(ct);
        var acceptedUser = await _notifications.UserForEmployeeAsync(caseInfo.AcceptedByEmployeeId, ct);
        _notifications.Raise(acceptedUser, "COMPLETED_AWAITING_DELIVERY",
            $"設備完修待交付：{caseInfo.RepairReceiptNo}",
            $"案件 {caseInfo.RepairReceiptNo} 序號 {d.SerialNumber} 已完修，待交付客戶。",
            "RepairCaseDevice", d.Id);
        if (d.SpareProvided)
            _notifications.Raise(acceptedUser, "SPARE_RETURN_TODO",
                $"備品歸還待辦：{caseInfo.RepairReceiptNo}",
                $"序號 {d.SerialNumber} 已完修，請安排借出備品歸還。",
                "RepairCaseDevice", d.Id);

        await _db.SaveChangesAsync(ct);
        await _cases.RecomputeRollupAsync(d.RepairCaseId, ct);
    }

    /// <summary>Cancel a single device (reason required).</summary>
    public async Task CancelAsync(Guid id, CancelRequest request, CancellationToken ct = default)
    {
        DeviceWorkflow.RequireRole(_current, DeviceWorkflow.CancelRoles);
        if (string.IsNullOrWhiteSpace(request.Reason)) throw AppException.Validation("必須填寫取消原因");
        var d = await RequireDeviceAsync(id, ct, track: true);
        if (DeviceWorkflow.IsTerminal(d.RepairStatus)) throw AppException.Business("設備已結案");

        d.RepairStatus = DeviceRepairStatus.Cancelled;
        d.CancelReason = request.Reason;
        _activity.Write("RepairCaseDevice", d.Id, "CANCELLED", $"取消：{request.Reason}");
        await _db.SaveChangesAsync(ct);
        await _cases.RecomputeRollupAsync(d.RepairCaseId, ct);
    }

    /// <summary>Shared event-driven transition entry used by quotation/outsourcing/spare services.</summary>
    public async Task RaiseEventAsync(RepairCaseDevice device, string @event, string description,
        bool checkRole = true, CancellationToken ct = default)
    {
        var t = DeviceWorkflow.Require(device.RepairStatus, @event);
        if (checkRole) DeviceWorkflow.RequireRole(_current, t.Roles);
        TransitionCore(device, t, description);
        await Task.CompletedTask;
    }

    private void TransitionCore(RepairCaseDevice d, DeviceWorkflow.Transition t, string? description)
    {
        var before = d.RepairStatus;
        d.RepairStatus = t.To;
        _db.AuditLogs.Add(new AuditLog
        {
            OccurredAt = _clock.UtcNow,
            UserId = _current.UserId,
            Username = _current.Username,
            Module = "Repair",
            EntityType = "RepairCaseDevice",
            EntityId = d.Id.ToString(),
            Action = $"TRANSITION:{t.Event}",
            BeforeValue = $"\"{before}\"",
            AfterValue = $"\"{t.To}\"",
            Result = "SUCCESS",
        });
        _activity.Write("RepairCaseDevice", d.Id, t.Event, description ?? $"{before} → {t.To}");
    }

    private static void ValidateCompletion(RepairCaseDevice d)
    {
        // §11 完修必填
        var missing = new List<string>();
        if (d.ActualCompletionDate is null) missing.Add("實際完成日");
        if (d.RepairEmployeeId is null) missing.Add("維修人");
        if (string.IsNullOrWhiteSpace(d.FailureCause)) missing.Add("故障原因");
        if (string.IsNullOrWhiteSpace(d.RepairAction)) missing.Add("維修處理方式");
        if (string.IsNullOrWhiteSpace(d.RepairResult)) missing.Add("維修結果");
        if (string.IsNullOrWhiteSpace(d.TestResult)) missing.Add("測試結果");
        if (missing.Count > 0)
            throw AppException.Business($"完修必填欄位缺漏：{string.Join("、", missing)}");
    }

    private async Task NotifyAssignmentAsync(RepairCaseDevice d, Guid employeeId, CancellationToken ct)
    {
        var user = await _notifications.UserForEmployeeAsync(employeeId, ct);
        var receiptNo = await _db.RepairCases.AsNoTracking().Where(c => c.Id == d.RepairCaseId)
            .Select(c => c.RepairReceiptNo).FirstOrDefaultAsync(ct) ?? string.Empty;
        _notifications.Raise(user, "REPAIR_ASSIGNED",
            $"指派維修：{receiptNo}",
            $"您被指派維修案件 {receiptNo} 的設備（序號 {d.SerialNumber}）。",
            "RepairCaseDevice", d.Id);
    }

    // ── Parts (§11 更換零件) ──────────────────────────────────────────
    public async Task<IReadOnlyList<PartDto>> ListPartsAsync(Guid deviceId, CancellationToken ct = default)
    {
        await RequireDeviceAsync(deviceId, ct, track: false);
        return await _db.RepairParts.AsNoTracking()
            .Where(p => p.RepairCaseDeviceId == deviceId)
            .OrderBy(p => p.CreatedAt)
            .Select(p => new PartDto(p.Id, p.Name, p.PartNo, p.Quantity, p.UnitPrice, p.Note, p.Version))
            .ToListAsync(ct);
    }

    public async Task<Guid> AddPartAsync(Guid deviceId, UpsertPartRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) throw AppException.Validation("零件名稱為必填");
        await RequireDeviceAsync(deviceId, ct, track: false);
        var part = new RepairPart
        {
            RepairCaseDeviceId = deviceId,
            Name = request.Name.Trim(),
            PartNo = request.PartNo,
            Quantity = request.Quantity <= 0 ? 1 : request.Quantity,
            UnitPrice = request.UnitPrice,
            Note = request.Note,
        };
        _db.RepairParts.Add(part);
        await _db.SaveChangesAsync(ct);
        return part.Id;
    }

    public async Task DeletePartAsync(Guid deviceId, Guid partId, CancellationToken ct = default)
    {
        var part = await _db.RepairParts.FirstOrDefaultAsync(p => p.Id == partId && p.RepairCaseDeviceId == deviceId, ct)
            ?? throw AppException.NotFound("找不到零件");
        part.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
    }

    public Task<IReadOnlyList<ActivityLog>> TimelineAsync(Guid deviceId, CancellationToken ct = default)
        => _activity.TimelineAsync("RepairCaseDevice", deviceId, ct);

    // ── Helpers ───────────────────────────────────────────────────────
    internal async Task<RepairCaseDevice> RequireDeviceAsync(Guid id, CancellationToken ct, bool track)
    {
        var scope = await _scope.ResolveAsync(ct);
        var query = track ? _db.RepairCaseDevices.AsQueryable() : _db.RepairCaseDevices.AsNoTracking();
        return await _scope.Filter(query, scope)
                .Include(d => d.Product)
                .Include(d => d.RepairEmployee)
                .Include(d => d.RepairCase)!.ThenInclude(c => c!.Customer)
                .FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw AppException.NotFound("找不到設備");
    }
}
