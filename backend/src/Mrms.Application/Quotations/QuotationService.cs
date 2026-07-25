using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Notifications;
using Mrms.Application.Repair;
using Mrms.Application.Security;
using Mrms.Domain.Enums;
using Mrms.Domain.Quotations;
using Mrms.Domain.SystemConfig;

namespace Mrms.Application.Quotations;

public sealed record QuotationItemDto(Guid Id, Guid? RepairCaseDeviceId, string? DeviceSerial, string Description,
    decimal Quantity, decimal UnitPrice, decimal Amount);

public sealed record QuotationVersionDto(Guid Id, int VersionNo, string QuotationType, decimal NetAmount,
    decimal TaxAmount, decimal GrossAmount, string Status, DateTimeOffset? IssuedAt, bool Locked, string? Reason,
    IReadOnlyList<QuotationItemDto> Items);

public sealed record QuotationDto(Guid Id, Guid RepairCaseId, string RepairReceiptNo, string CustomerName,
    string QuotationNo, int CurrentVersionNo, string Status, string Currency, DateOnly? ValidUntil,
    DateTimeOffset? AcceptedAt, string? AcceptedBy, QuotationVersionDto CurrentVersion,
    IReadOnlyList<QuotationVersionDto> Versions, int Version);

public sealed record QuotationListItemDto(Guid Id, string QuotationNo, Guid RepairCaseId, string RepairReceiptNo,
    string CustomerName, int CurrentVersionNo, string Status, decimal GrossAmount, DateOnly? ValidUntil,
    DateTimeOffset CreatedAt);

public sealed record ItemInput(Guid? RepairCaseDeviceId, string Description, decimal Quantity, decimal UnitPrice);

public sealed record CreateQuotationRequest(Guid RepairCaseId, DateOnly? ValidUntil, IReadOnlyList<ItemInput> Items);
public sealed record UpdateDraftRequest(DateOnly? ValidUntil, IReadOnlyList<ItemInput> Items, int Version);
public sealed record IssueRequest(bool NeedsCustomerConfirmation);
public sealed record AcceptRequest(string AcceptedBy);
public sealed record RejectRequest(string Reason, bool CancelDevices);
public sealed record NewVersionRequest(string QuotationType, string Reason, IReadOnlyList<ItemInput>? Items);

public sealed class QuotationFilter : PageRequest
{
    public string? Status { get; set; }
    public Guid? RepairCaseId { get; set; }
}

/// <summary>
/// Quotation lifecycle (§12): case-scoped quotations with immutable issued versions; price changes
/// always create a new version (§12.1.7/8, AC-007). Amounts: net + tax(param rate) = gross (AC-008).
/// </summary>
public class QuotationService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _current;
    private readonly IClock _clock;
    private readonly ISequenceService _seq;
    private readonly ISystemParams _params;
    private readonly RepairCaseService _cases;
    private readonly RepairDeviceService _devices;
    private readonly NotificationService _notifications;
    private readonly ActivityWriter _activity;

    public QuotationService(IAppDbContext db, ICurrentUser current, IClock clock, ISequenceService seq,
        ISystemParams systemParams, RepairCaseService cases, RepairDeviceService devices,
        NotificationService notifications, ActivityWriter activity)
    {
        _db = db;
        _current = current;
        _clock = clock;
        _seq = seq;
        _params = systemParams;
        _cases = cases;
        _devices = devices;
        _notifications = notifications;
        _activity = activity;
    }

    // ── Queries ───────────────────────────────────────────────────────
    public async Task<PagedResult<QuotationListItemDto>> ListAsync(QuotationFilter filter, CancellationToken ct = default)
    {
        var query = _db.Quotations.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var s = filter.Search.Trim();
            query = query.Where(q => q.QuotationNo.Contains(s) || q.RepairCase!.RepairReceiptNo.Contains(s)
                || q.RepairCase!.Customer!.Name.Contains(s));
        }
        if (!string.IsNullOrWhiteSpace(filter.Status) && Enum.TryParse<QuotationStatus>(filter.Status, true, out var st))
            query = query.Where(q => q.Status == st);
        if (filter.RepairCaseId is { } caseId) query = query.Where(q => q.RepairCaseId == caseId);

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(q => q.CreatedAt)
            .Skip(filter.Skip).Take(filter.PageSize)
            .Select(q => new QuotationListItemDto(q.Id, q.QuotationNo, q.RepairCaseId,
                q.RepairCase!.RepairReceiptNo, q.RepairCase!.Customer!.Name, q.CurrentVersionNo,
                q.Status.ToString(),
                q.Versions.Where(v => v.VersionNo == q.CurrentVersionNo).Select(v => v.GrossAmount).FirstOrDefault(),
                q.ValidUntil, q.CreatedAt))
            .ToListAsync(ct);
        return new PagedResult<QuotationListItemDto>(items, filter.Page, filter.PageSize, total);
    }

    public async Task<QuotationDto> GetAsync(Guid id, CancellationToken ct = default)
    {
        var q = await _db.Quotations.AsNoTracking()
            .Include(x => x.RepairCase)!.ThenInclude(c => c!.Customer)
            .Include(x => x.Versions.OrderBy(v => v.VersionNo)).ThenInclude(v => v.Items).ThenInclude(i => i.RepairCaseDevice)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw AppException.NotFound("找不到報價單");
        return ToDto(q);
    }

    // ── Commands ──────────────────────────────────────────────────────
    public async Task<Guid> CreateAsync(CreateQuotationRequest request, CancellationToken ct = default)
    {
        if (request.Items.Count == 0) throw AppException.Validation("報價至少需一筆明細");
        var repairCase = await _db.RepairCases.FirstOrDefaultAsync(c => c.Id == request.RepairCaseId, ct)
            ?? throw AppException.NotFound("找不到送修案件");
        if (repairCase.CaseStatus is CaseStatus.Delivered or CaseStatus.Cancelled)
            throw AppException.Business("案件已結案，不可建立報價");

        var seq = await _seq.NextAsync($"quotation:{_cases.Today():yyyyMM}", ct);
        var quotation = new Quotation
        {
            RepairCaseId = request.RepairCaseId,
            QuotationNo = $"QT-{_cases.Today():yyyyMM}-{seq:0000}",
            CurrentVersionNo = 1,
            Status = QuotationStatus.Draft,
            ValidUntil = request.ValidUntil,
        };
        _db.Quotations.Add(quotation);

        var version = new QuotationVersion
        {
            QuotationId = quotation.Id,
            VersionNo = 1,
            QuotationType = QuotationType.Original,
            Status = QuotationStatus.Draft,
        };
        _db.QuotationVersions.Add(version);
        await FillItemsAsync(version, request.Items, request.RepairCaseId, ct);

        _activity.Write("Quotation", quotation.Id, "CREATED", $"建立報價 {quotation.QuotationNo}");
        await _db.SaveChangesAsync(ct);
        return quotation.Id;
    }

    /// <summary>Edits the current version while still DRAFT (locked/issued versions are immutable, AC-007).</summary>
    public async Task UpdateDraftAsync(Guid id, UpdateDraftRequest request, CancellationToken ct = default)
    {
        var (quotation, version) = await RequireCurrentAsync(id, ct);
        Identity.Users.UserService.EnsureVersion(quotation.Version, request.Version);
        EnsureEditable(version);

        quotation.ValidUntil = request.ValidUntil;
        var oldItems = await _db.QuotationItems.Where(i => i.QuotationVersionId == version.Id).ToListAsync(ct);
        _db.QuotationItems.RemoveRange(oldItems);
        await FillItemsAsync(version, request.Items, quotation.RepairCaseId, ct);
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>送出 (§12.3 DRAFT → ISSUED); optionally straight to 待客戶確認 which flips devices (AR-004).</summary>
    public async Task IssueAsync(Guid id, IssueRequest request, CancellationToken ct = default)
    {
        var (quotation, version) = await RequireCurrentAsync(id, ct);
        if (version.Status != QuotationStatus.Draft)
            throw AppException.Business("僅草稿版本可送出");
        if (!version.Items.Any() && !await _db.QuotationItems.AnyAsync(i => i.QuotationVersionId == version.Id, ct))
            throw AppException.Business("報價無明細，不可送出");

        version.Status = QuotationStatus.Issued;
        version.IssuedAt = _clock.UtcNow;
        version.Locked = true; // §12.1.7 已送出不得修改
        quotation.Status = QuotationStatus.Issued;
        _activity.Write("Quotation", quotation.Id, "ISSUED", $"報價 {quotation.QuotationNo} v{version.VersionNo} 送出");

        if (request.NeedsCustomerConfirmation)
            await MarkWaitingCustomerAsync(quotation, version, ct);

        await _db.SaveChangesAsync(ct);
    }

    /// <summary>ISSUED → WAITING_CUSTOMER (§12.3 需客戶確認) + device event + notify (AR-004).</summary>
    public async Task SendForConfirmationAsync(Guid id, CancellationToken ct = default)
    {
        var (quotation, version) = await RequireCurrentAsync(id, ct);
        if (version.Status != QuotationStatus.Issued)
            throw AppException.Business("僅已送出版本可轉待客戶確認");
        await MarkWaitingCustomerAsync(quotation, version, ct);
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>客戶接受 (§12.3): lock version, update case totals, devices back to REPAIRING (AR-004).</summary>
    public async Task AcceptAsync(Guid id, AcceptRequest request, CancellationToken ct = default)
    {
        DeviceWorkflow.RequireRole(_current, new[] { RoleCodes.Quotation, RoleCodes.TechManager });
        if (string.IsNullOrWhiteSpace(request.AcceptedBy)) throw AppException.Validation("必須填寫客戶代表");

        var (quotation, version) = await RequireCurrentAsync(id, ct);
        if (version.Status != QuotationStatus.WaitingCustomer)
            throw AppException.Business("僅待客戶確認版本可接受");

        version.Status = QuotationStatus.Accepted;
        version.Locked = true;
        quotation.Status = QuotationStatus.Accepted;
        quotation.AcceptedAt = _clock.UtcNow;
        quotation.AcceptedBy = request.AcceptedBy.Trim();
        _activity.Write("Quotation", quotation.Id, "ACCEPTED", $"客戶接受報價 {quotation.QuotationNo} v{version.VersionNo}");

        // Devices linked to this quotation waiting on the customer resume repairing.
        foreach (var d in await AffectedDevicesAsync(quotation, version, DeviceRepairStatus.WaitingCustomer, ct))
            await _devices.RaiseEventAsync(d, DeviceWorkflow.Events.QuotationAccepted, "客戶接受報價，恢復維修", checkRole: false, ct);

        await _db.SaveChangesAsync(ct);
        await _cases.RefreshTotalsAsync(quotation.RepairCaseId, ct);
        await _cases.RecomputeRollupAsync(quotation.RepairCaseId, ct);
    }

    /// <summary>客戶拒絕 (§12.3 REJECTED; §10.3 拒絕並取消 → devices CANCELLED, reason required).</summary>
    public async Task RejectAsync(Guid id, RejectRequest request, CancellationToken ct = default)
    {
        DeviceWorkflow.RequireRole(_current, new[] { RoleCodes.Quotation, RoleCodes.TechManager });
        if (string.IsNullOrWhiteSpace(request.Reason)) throw AppException.Validation("必須填寫拒絕原因");

        var (quotation, version) = await RequireCurrentAsync(id, ct);
        if (version.Status != QuotationStatus.WaitingCustomer)
            throw AppException.Business("僅待客戶確認版本可拒絕");

        version.Status = QuotationStatus.Rejected;
        quotation.Status = QuotationStatus.Rejected;
        _activity.Write("Quotation", quotation.Id, "REJECTED", $"客戶拒絕報價：{request.Reason}");

        if (request.CancelDevices)
        {
            foreach (var d in await AffectedDevicesAsync(quotation, version, DeviceRepairStatus.WaitingCustomer, ct))
            {
                await _devices.RaiseEventAsync(d, DeviceWorkflow.Events.QuotationRejected, $"客戶拒絕報價並取消：{request.Reason}", checkRole: false, ct);
                d.CancelReason = request.Reason;
            }
        }

        await _db.SaveChangesAsync(ct);
        await _cases.RecomputeRollupAsync(quotation.RepairCaseId, ct);
    }

    /// <summary>調價／追加 (§12.1.8, §12.3): ACCEPTED current → SUPERSEDED, new DRAFT version created (AC-007).</summary>
    public async Task<int> NewVersionAsync(Guid id, NewVersionRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Reason)) throw AppException.Validation("必須填寫調整或追加原因");
        var type = Enum.TryParse<QuotationType>(request.QuotationType, true, out var qt) && qt != QuotationType.Original
            ? qt
            : throw AppException.Validation("版本類型須為 ADDITIONAL 或 ADJUSTMENT");

        var (quotation, version) = await RequireCurrentAsync(id, ct);
        if (version.Status is QuotationStatus.Draft)
            throw AppException.Business("草稿版本可直接編輯，無需新版本");
        if (version.Status == QuotationStatus.Accepted)
        {
            version.Status = QuotationStatus.Superseded;
            _activity.Write("Quotation", quotation.Id, "SUPERSEDED", $"v{version.VersionNo} 因新版本作廢");
        }
        // Rejected / Expired / Issued: old version keeps its terminal status; a new draft version begins.

        var newVersion = new QuotationVersion
        {
            QuotationId = quotation.Id,
            VersionNo = quotation.CurrentVersionNo + 1,
            QuotationType = type,
            Status = QuotationStatus.Draft,
            Reason = request.Reason.Trim(),
        };
        _db.QuotationVersions.Add(newVersion);

        var items = request.Items;
        if (items is null or { Count: 0 })
        {
            // Copy items forward from the previous version.
            var prev = await _db.QuotationItems.AsNoTracking()
                .Where(i => i.QuotationVersionId == version.Id)
                .Select(i => new ItemInput(i.RepairCaseDeviceId, i.Description, i.Quantity, i.UnitPrice))
                .ToListAsync(ct);
            items = prev;
        }
        await FillItemsAsync(newVersion, items, quotation.RepairCaseId, ct);

        quotation.CurrentVersionNo = newVersion.VersionNo;
        quotation.Status = QuotationStatus.Draft;
        quotation.AcceptedAt = null;
        quotation.AcceptedBy = null;

        _activity.Write("Quotation", quotation.Id, "NEW_VERSION", $"建立 v{newVersion.VersionNo}（{type}）：{request.Reason}");
        await _db.SaveChangesAsync(ct);
        await _cases.RefreshTotalsAsync(quotation.RepairCaseId, ct);
        return newVersion.VersionNo;
    }

    // ── Internals ─────────────────────────────────────────────────────
    private async Task MarkWaitingCustomerAsync(Quotation quotation, QuotationVersion version, CancellationToken ct)
    {
        version.Status = QuotationStatus.WaitingCustomer;
        quotation.Status = QuotationStatus.WaitingCustomer;

        foreach (var d in await AffectedDevicesAsync(quotation, version,
                     null, ct, onlyStatuses: new[] { DeviceRepairStatus.Received, DeviceRepairStatus.Repairing }))
            await _devices.RaiseEventAsync(d, DeviceWorkflow.Events.QuotationIssued, "報價送出，待客戶確認", checkRole: false, ct);

        var repairCase = await _db.RepairCases.AsNoTracking().Where(c => c.Id == quotation.RepairCaseId)
            .Select(c => new { c.RepairReceiptNo, c.AcceptedByEmployeeId }).FirstAsync(ct);
        var user = await _notifications.UserForEmployeeAsync(repairCase.AcceptedByEmployeeId, ct);
        _notifications.Raise(user, "QUOTE_WAITING_CUSTOMER",
            $"報價待客戶確認：{quotation.QuotationNo}",
            $"案件 {repairCase.RepairReceiptNo} 的報價 {quotation.QuotationNo} 已送出，等待客戶確認。",
            "Quotation", quotation.Id);
        _activity.Write("Quotation", quotation.Id, "WAITING_CUSTOMER", "報價轉待客戶確認");
    }

    private async Task<List<Domain.Repair.RepairCaseDevice>> AffectedDevicesAsync(Quotation quotation,
        QuotationVersion version, DeviceRepairStatus? requiredStatus, CancellationToken ct,
        DeviceRepairStatus[]? onlyStatuses = null)
    {
        var deviceIds = await _db.QuotationItems.AsNoTracking()
            .Where(i => i.QuotationVersionId == version.Id && i.RepairCaseDeviceId != null)
            .Select(i => i.RepairCaseDeviceId!.Value)
            .Distinct()
            .ToListAsync(ct);

        var query = _db.RepairCaseDevices.Where(d => d.RepairCaseId == quotation.RepairCaseId);
        query = deviceIds.Count > 0
            ? query.Where(d => deviceIds.Contains(d.Id))
            : query; // no device-specific items → the quotation covers the whole case
        if (requiredStatus is { } rs) query = query.Where(d => d.RepairStatus == rs);
        if (onlyStatuses is { Length: > 0 }) query = query.Where(d => onlyStatuses.Contains(d.RepairStatus));
        return await query.ToListAsync(ct);
    }

    private async Task FillItemsAsync(QuotationVersion version, IReadOnlyList<ItemInput> items, Guid caseId, CancellationToken ct)
    {
        decimal net = 0;
        foreach (var input in items)
        {
            if (string.IsNullOrWhiteSpace(input.Description)) throw AppException.Validation("明細描述為必填");
            if (input.RepairCaseDeviceId is { } deviceId
                && !await _db.RepairCaseDevices.AnyAsync(d => d.Id == deviceId && d.RepairCaseId == caseId, ct))
                throw AppException.Validation("明細指定的設備不屬於本案件");

            var quantity = input.Quantity <= 0 ? 1 : input.Quantity;
            var amount = Math.Round(quantity * input.UnitPrice, 2, MidpointRounding.AwayFromZero);
            net += amount;
            _db.QuotationItems.Add(new QuotationItem
            {
                QuotationVersionId = version.Id,
                RepairCaseDeviceId = input.RepairCaseDeviceId,
                Description = input.Description.Trim(),
                Quantity = quantity,
                UnitPrice = input.UnitPrice,
                Amount = amount,
            });
        }

        var rate = await _params.GetDecimalAsync(ParamKeys.TaxRate, 0.05m, ct);
        version.NetAmount = net;
        version.TaxAmount = Math.Round(net * rate, 2, MidpointRounding.AwayFromZero);
        version.GrossAmount = version.NetAmount + version.TaxAmount;
    }

    private void EnsureEditable(QuotationVersion version)
    {
        // §26.5: issued or accepted versions are never overwritten.
        if (version.Locked || version.Status is not QuotationStatus.Draft)
            throw AppException.Business("已送出或已接受的報價版本不得修改，請建立新版本");
    }

    private async Task<(Quotation Quotation, QuotationVersion Version)> RequireCurrentAsync(Guid id, CancellationToken ct)
    {
        var quotation = await _db.Quotations
            .Include(q => q.Versions)
            .FirstOrDefaultAsync(q => q.Id == id, ct)
            ?? throw AppException.NotFound("找不到報價單");
        var version = quotation.Versions.FirstOrDefault(v => v.VersionNo == quotation.CurrentVersionNo)
            ?? throw AppException.NotFound("找不到報價版本");
        return (quotation, version);
    }

    private static QuotationDto ToDto(Quotation q)
    {
        var versions = q.Versions.OrderBy(v => v.VersionNo).Select(v => new QuotationVersionDto(
            v.Id, v.VersionNo, v.QuotationType.ToString(), v.NetAmount, v.TaxAmount, v.GrossAmount,
            v.Status.ToString(), v.IssuedAt, v.Locked, v.Reason,
            v.Items.Select(i => new QuotationItemDto(i.Id, i.RepairCaseDeviceId,
                i.RepairCaseDevice?.SerialNumber, i.Description, i.Quantity, i.UnitPrice, i.Amount)).ToList()))
            .ToList();
        var current = versions.First(v => v.VersionNo == q.CurrentVersionNo);
        return new QuotationDto(q.Id, q.RepairCaseId, q.RepairCase!.RepairReceiptNo, q.RepairCase!.Customer!.Name,
            q.QuotationNo, q.CurrentVersionNo, q.Status.ToString(), q.Currency, q.ValidUntil, q.AcceptedAt,
            q.AcceptedBy, current, versions, q.Version);
    }
}
