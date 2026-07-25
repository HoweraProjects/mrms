using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Notifications;
using Mrms.Application.Repair;
using Mrms.Application.Security;
using Mrms.Domain.Enums;
using Mrms.Domain.InventorySpare;

namespace Mrms.Application.InventorySpare;

public sealed record SpareDto(Guid Id, Guid? ProductId, string? ProductName, string SerialNumber, string Status,
    string SourceType, string? Location, Guid? CurrentCustomerId, string? CurrentCustomerName, Guid? CurrentCaseId,
    string? Note, int Version);

public sealed record UpsertSpareRequest(Guid? ProductId, string SerialNumber, string? Location, string SourceType,
    string? Note, int? Version);

public sealed record MovementDto(Guid Id, string MovementType, string StatusAfter, Guid? RepairCaseDeviceId,
    Guid? CustomerId, string? Reason, DateTimeOffset OccurredAt);

public sealed record LoanDto(Guid Id, Guid SpareDeviceId, string SpareSerial, Guid RepairCaseDeviceId,
    string DeviceSerial, string RepairReceiptNo, DateTimeOffset LoanedAt, DateOnly? DueDate,
    DateTimeOffset? ReturnedAt, bool ReturnChecked, string? Note);

public sealed record LoanSpareRequest(string SpareSerialNumber, DateOnly? DueDate, string? Note);
public sealed record ReturnLoanRequest(bool Checked, string? Note);
public sealed record ReplaceRequest(string ReplacementSerialNumber, string? Reason);
public sealed record AdjustSpareRequest(string Status, string? Reason);

public sealed class SpareFilter : PageRequest
{
    public string? Status { get; set; }
}

/// <summary>
/// Spare-device lifecycle (§14): stock, movements (append-only), loans (AR-007, AC-010) and
/// direct replacement (§14.3, AR-006, AC-009).
/// </summary>
public class SpareService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _current;
    private readonly IClock _clock;
    private readonly ISystemParams _params;
    private readonly RepairCaseService _cases;
    private readonly RepairDeviceService _devices;
    private readonly NotificationService _notifications;
    private readonly ActivityWriter _activity;

    public SpareService(IAppDbContext db, ICurrentUser current, IClock clock, ISystemParams systemParams,
        RepairCaseService cases, RepairDeviceService devices, NotificationService notifications, ActivityWriter activity)
    {
        _db = db;
        _current = current;
        _clock = clock;
        _params = systemParams;
        _cases = cases;
        _devices = devices;
        _notifications = notifications;
        _activity = activity;
    }

    // ── Stock ─────────────────────────────────────────────────────────
    public async Task<PagedResult<SpareDto>> ListAsync(SpareFilter filter, CancellationToken ct = default)
    {
        var query = _db.SpareDevices.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var ns = SerialNumber.Normalize(filter.Search);
            query = query.Where(s => s.NormalizedSerialNumber.Contains(ns)
                || (s.Product != null && s.Product.Name.Contains(filter.Search.Trim())));
        }
        if (!string.IsNullOrWhiteSpace(filter.Status) && Enum.TryParse<SpareDeviceStatus>(filter.Status, true, out var st))
            query = query.Where(s => s.Status == st);

        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(s => s.SerialNumber)
            .Skip(filter.Skip).Take(filter.PageSize)
            .Select(s => new SpareDto(s.Id, s.ProductId, s.Product != null ? s.Product.Name : null, s.SerialNumber,
                s.Status.ToString(), s.SourceType, s.Location, s.CurrentCustomerId,
                s.CurrentCustomerId != null
                    ? _db.Customers.Where(c => c.Id == s.CurrentCustomerId).Select(c => c.Name).FirstOrDefault()
                    : null,
                s.CurrentCaseId, s.Note, s.Version))
            .ToListAsync(ct);
        return new PagedResult<SpareDto>(items, filter.Page, filter.PageSize, total);
    }

    public async Task<Guid> CreateAsync(UpsertSpareRequest request, CancellationToken ct = default)
    {
        var normalized = SerialNumber.Normalize(request.SerialNumber);
        if (normalized.Length == 0) throw AppException.Validation("備品序號為必填");
        if (await _db.SpareDevices.AnyAsync(s => s.NormalizedSerialNumber == normalized, ct))
            throw AppException.Conflict("備品序號已存在", ErrorCodes.Duplicate);

        var spare = new SpareDevice
        {
            ProductId = request.ProductId,
            SerialNumber = SerialNumber.Display(request.SerialNumber),
            NormalizedSerialNumber = normalized,
            Status = SpareDeviceStatus.Available,
            SourceType = string.IsNullOrWhiteSpace(request.SourceType) ? "PURCHASED" : request.SourceType,
            Location = request.Location,
            Note = request.Note,
        };
        _db.SpareDevices.Add(spare);
        AddMovement(spare, SpareMovementType.Inbound, null, null, "入庫");
        await _db.SaveChangesAsync(ct);
        return spare.Id;
    }

    public async Task UpdateAsync(Guid id, UpsertSpareRequest request, CancellationToken ct = default)
    {
        var spare = await RequireSpareAsync(id, ct);
        if (request.Version is { } version) Identity.Users.UserService.EnsureVersion(spare.Version, version);
        spare.ProductId = request.ProductId;
        spare.Location = request.Location;
        spare.Note = request.Note;
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>Manual status adjustment (盤點調整 / 報廢 §14.2). Loan/transfer must use their commands.</summary>
    public async Task AdjustAsync(Guid id, AdjustSpareRequest request, CancellationToken ct = default)
    {
        var spare = await RequireSpareAsync(id, ct);
        var target = Enum.TryParse<SpareDeviceStatus>(request.Status, true, out var st) ? st
            : throw AppException.Validation("狀態無效");
        if (target is SpareDeviceStatus.Loaned or SpareDeviceStatus.Transferred)
            throw AppException.Business("借出／永久移轉須透過借出或直接替換作業");

        spare.Status = target;
        AddMovement(spare, target == SpareDeviceStatus.Scrapped ? SpareMovementType.Scrap : SpareMovementType.Adjust,
            null, null, request.Reason ?? "盤點調整");
        await _db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<MovementDto>> MovementsAsync(Guid id, CancellationToken ct = default)
    {
        await RequireSpareAsync(id, ct);
        return await _db.SpareDeviceMovements.AsNoTracking()
            .Where(m => m.SpareDeviceId == id)
            .OrderByDescending(m => m.OccurredAt)
            .Select(m => new MovementDto(m.Id, m.MovementType.ToString(), m.StatusAfter.ToString(),
                m.RepairCaseDeviceId, m.CustomerId, m.Reason, m.OccurredAt))
            .ToListAsync(ct);
    }

    // ── Loans (§14.4, AR-007, AC-010) ─────────────────────────────────
    public async Task<PagedResult<LoanDto>> ListLoansAsync(PageRequest page, bool openOnly, CancellationToken ct = default)
    {
        var query = _db.SpareDeviceLoans.AsNoTracking().AsQueryable();
        if (openOnly) query = query.Where(l => l.ReturnedAt == null);
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(l => l.LoanedAt)
            .Skip(page.Skip).Take(page.PageSize)
            .Select(l => new LoanDto(l.Id, l.SpareDeviceId, l.SpareDevice!.SerialNumber, l.RepairCaseDeviceId,
                l.RepairCaseDevice!.SerialNumber, l.RepairCaseDevice!.RepairCase!.RepairReceiptNo,
                l.LoanedAt, l.DueDate, l.ReturnedAt, l.ReturnChecked, l.Note))
            .ToListAsync(ct);
        return new PagedResult<LoanDto>(items, page.Page, page.PageSize, total);
    }

    /// <summary>提供備品 (AR-007): loan record + spare → LOANED; original device stays in repair.</summary>
    public async Task<Guid> LoanAsync(Guid repairCaseDeviceId, LoanSpareRequest request, CancellationToken ct = default)
    {
        DeviceWorkflow.RequireRole(_current, new[] { RoleCodes.Warehouse, RoleCodes.TechManager, RoleCodes.Service });
        var device = await _devices.RequireDeviceAsync(repairCaseDeviceId, ct, track: true);
        if (DeviceWorkflow.IsTerminal(device.RepairStatus))
            throw AppException.Business("設備已結案，不可借出備品");

        var normalized = SerialNumber.Normalize(request.SpareSerialNumber);
        var spare = await _db.SpareDevices.FirstOrDefaultAsync(s => s.NormalizedSerialNumber == normalized, ct)
            ?? throw AppException.NotFound("找不到備品");
        if (spare.Status != SpareDeviceStatus.Available)
            throw AppException.Business($"備品目前狀態為 {spare.Status}，僅 AVAILABLE 可借出（AC-010）");

        var caseInfo = await _db.RepairCases.AsNoTracking().Where(c => c.Id == device.RepairCaseId)
            .Select(c => new { c.Id, c.CustomerId }).FirstAsync(ct);

        var dueDays = await _params.GetIntAsync(Domain.SystemConfig.ParamKeys.SpareLoanDueDays, 30, ct);
        var loan = new SpareDeviceLoan
        {
            SpareDeviceId = spare.Id,
            RepairCaseDeviceId = device.Id,
            LoanedAt = _clock.UtcNow,
            DueDate = request.DueDate ?? _cases.Today().AddDays(dueDays),
            Note = request.Note,
        };
        _db.SpareDeviceLoans.Add(loan);

        spare.Status = SpareDeviceStatus.Loaned;
        spare.CurrentCustomerId = caseInfo.CustomerId;
        spare.CurrentCaseId = caseInfo.Id;
        AddMovement(spare, SpareMovementType.Loan, device.Id, caseInfo.CustomerId, "借出備品");

        device.SpareProvided = true;
        _activity.Write("RepairCaseDevice", device.Id, "SPARE_LOANED", $"借出備品 {spare.SerialNumber}");
        await _db.SaveChangesAsync(ct);
        return loan.Id;
    }

    /// <summary>備品歸還: check before restock — only checked returns go back to AVAILABLE (AC-010).</summary>
    public async Task ReturnLoanAsync(Guid loanId, ReturnLoanRequest request, CancellationToken ct = default)
    {
        var loan = await _db.SpareDeviceLoans
            .Include(l => l.SpareDevice)
            .FirstOrDefaultAsync(l => l.Id == loanId, ct)
            ?? throw AppException.NotFound("找不到借出紀錄");
        if (loan.ReturnedAt is not null) throw AppException.Business("借出紀錄已歸還");

        loan.ReturnedAt = _clock.UtcNow;
        loan.ReturnChecked = request.Checked;
        loan.Note = request.Note ?? loan.Note;

        var spare = loan.SpareDevice!;
        spare.CurrentCustomerId = null;
        spare.CurrentCaseId = null;
        spare.Status = request.Checked ? SpareDeviceStatus.Available : SpareDeviceStatus.Repairing;
        AddMovement(spare, SpareMovementType.Return, loan.RepairCaseDeviceId, null,
            request.Checked ? "歸還並檢查合格" : "歸還待檢查／整備");

        var device = await _db.RepairCaseDevices.FirstOrDefaultAsync(d => d.Id == loan.RepairCaseDeviceId, ct);
        if (device is not null)
        {
            device.SpareProvided = await _db.SpareDeviceLoans.AnyAsync(l =>
                l.RepairCaseDeviceId == device.Id && l.Id != loan.Id && l.ReturnedAt == null, ct);
            _activity.Write("RepairCaseDevice", device.Id, "SPARE_RETURNED", $"備品 {spare.SerialNumber} 歸還");
        }
        await _db.SaveChangesAsync(ct);
    }

    // ── Direct replacement (§14.3, AR-006, AC-009) ────────────────────
    /// <summary>
    /// 直接替換: the replacement spare transfers to the customer permanently; the customer's original
    /// unit becomes company stock pending follow-up repair. Device row → DELIVERED (§10.3).
    /// Never marks the original as repaired (§26.6).
    /// </summary>
    public async Task<Guid> ReplaceAsync(Guid repairCaseDeviceId, ReplaceRequest request, CancellationToken ct = default)
    {
        var device = await _devices.RequireDeviceAsync(repairCaseDeviceId, ct, track: true);
        var normalized = SerialNumber.Normalize(request.ReplacementSerialNumber);
        var spare = await _db.SpareDevices.FirstOrDefaultAsync(s => s.NormalizedSerialNumber == normalized, ct)
            ?? throw AppException.NotFound("找不到替換用備品");
        if (spare.Status != SpareDeviceStatus.Available)
            throw AppException.Business($"替換備品狀態為 {spare.Status}，僅 AVAILABLE 可用於替換");

        // §10.3: RECEIVED + 直接替換完成 → DELIVERED (role-guarded WAREHOUSE/TECH_MANAGER).
        await _devices.RaiseEventAsync(device, DeviceWorkflow.Events.DirectReplacement,
            $"直接替換：{spare.SerialNumber} 永久移轉給客戶", checkRole: true, ct);

        var caseInfo = await _db.RepairCases.AsNoTracking().Where(c => c.Id == device.RepairCaseId)
            .Select(c => new { c.CustomerId }).FirstAsync(ct);

        // Replacement unit: permanent transfer to the customer.
        spare.Status = SpareDeviceStatus.Transferred;
        spare.CurrentCustomerId = caseInfo.CustomerId;
        spare.CurrentCaseId = device.RepairCaseId;
        AddMovement(spare, SpareMovementType.Transfer, device.Id, caseInfo.CustomerId, "直接替換永久移轉");

        // Original faulty unit: becomes company stock, pending follow-up repair (§14.3.4/5).
        SpareDevice? originalAsSpare = null;
        if (!string.IsNullOrWhiteSpace(device.NormalizedSerialNumber)
            && !await _db.SpareDevices.AnyAsync(s => s.NormalizedSerialNumber == device.NormalizedSerialNumber, ct))
        {
            originalAsSpare = new SpareDevice
            {
                ProductId = device.ProductId,
                SerialNumber = device.SerialNumber,
                NormalizedSerialNumber = device.NormalizedSerialNumber,
                Status = SpareDeviceStatus.Repairing,
                SourceType = "REPAIRED_RETURN",
                Note = "直接替換回收之原設備，待後續維修",
            };
            _db.SpareDevices.Add(originalAsSpare);
            AddMovement(originalAsSpare, SpareMovementType.Repair, device.Id, null, "原設備回收，進入後續維修");
        }

        var record = new ReplacementRecord
        {
            RepairCaseDeviceId = device.Id,
            ReplacementSpareId = spare.Id,
            OriginalSerialNumber = device.SerialNumber,
            OriginalAsSpareId = originalAsSpare?.Id,
            ReplacedAt = _clock.UtcNow,
            Reason = request.Reason,
        };
        _db.ReplacementRecords.Add(record);

        device.DirectReplacement = true;
        device.Returned = true;
        device.ReturnedAt = _clock.UtcNow;
        _activity.Write("RepairCaseDevice", device.Id, "REPLACED",
            $"直接替換完成：{spare.SerialNumber} 交付客戶；原設備 {device.SerialNumber} 待後續維修");
        await _db.SaveChangesAsync(ct);
        await _cases.RecomputeRollupAsync(device.RepairCaseId, ct);
        return record.Id;
    }

    // ── Helpers ───────────────────────────────────────────────────────
    private void AddMovement(SpareDevice spare, SpareMovementType type, Guid? deviceId, Guid? customerId, string? reason)
        => _db.SpareDeviceMovements.Add(new SpareDeviceMovement
        {
            SpareDeviceId = spare.Id,
            MovementType = type,
            StatusAfter = spare.Status,
            RepairCaseDeviceId = deviceId,
            CustomerId = customerId,
            Reason = reason,
            OccurredAt = _clock.UtcNow,
        });

    private async Task<SpareDevice> RequireSpareAsync(Guid id, CancellationToken ct)
        => await _db.SpareDevices.FirstOrDefaultAsync(s => s.Id == id, ct)
           ?? throw AppException.NotFound("找不到備品");
}
