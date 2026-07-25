using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Notifications;
using Mrms.Application.Repair;
using Mrms.Application.Security;
using Mrms.Domain.Enums;
using Mrms.Domain.Outsourcing;

namespace Mrms.Application.Outsourcing;

public sealed record VendorDto(Guid Id, string Code, string Name, string? ContactPerson, string? Phone,
    string? Email, string? Address, string? Specialty, bool IsActive, string? Note, int Version);
public sealed record UpsertVendorRequest(string Code, string Name, string? ContactPerson, string? Phone,
    string? Email, string? Address, string? Specialty, bool IsActive, string? Note, int? Version);

public sealed record OutsourcingOrderDto(Guid Id, string OutsourcingNo, Guid RepairCaseDeviceId,
    string RepairReceiptNo, string DeviceSerial, Guid VendorId, string VendorName, string? VendorContact,
    string? VendorPhone, string? VendorAddress, DateOnly? OutsourcingDate, DateOnly? ExpectedShipDate,
    DateOnly? ExpectedCompletionDate, DateOnly? ActualCompletionDate, decimal? Cost, string? LogisticsMethod,
    string? TrackingNo, string? FaultDescription, string? VendorResult, string? Note, string Status,
    DateTimeOffset? SentAt, DateTimeOffset? ReturnedAt, bool IsOverdue, int Version);

public sealed record CreateOrderRequest(Guid RepairCaseDeviceId, Guid VendorId, DateOnly? OutsourcingDate,
    DateOnly? ExpectedShipDate, DateOnly? ExpectedCompletionDate, decimal? Cost, string? LogisticsMethod,
    string? TrackingNo, string? FaultDescription, string? Note);

public sealed record UpdateOrderRequest(DateOnly? OutsourcingDate, DateOnly? ExpectedShipDate,
    DateOnly? ExpectedCompletionDate, decimal? Cost, string? LogisticsMethod, string? TrackingNo,
    string? FaultDescription, string? Note, int Version);

public sealed record ReceiveOrderRequest(DateOnly? ActualCompletionDate, decimal? Cost, string? VendorResult,
    bool AcceptAsCompleted);

public sealed class OrderFilter : PageRequest
{
    public string? Status { get; set; }
    public Guid? VendorId { get; set; }
    public Guid? RepairCaseDeviceId { get; set; }
    public Guid? RepairCaseId { get; set; }
    public bool? Overdue { get; set; }
}

/// <summary>
/// Outsourcing module (§13): vendor master + order lifecycle. Sending an order flips the device to
/// OUTSOURCED; receiving flips it back to REPAIRING with an acceptance todo (AR-003) — or straight to
/// COMPLETED when the tech manager accepts on receipt (§10.3 回件即驗收完成).
/// </summary>
public class OutsourcingService
{
    private readonly IAppDbContext _db;
    private readonly ICurrentUser _current;
    private readonly IClock _clock;
    private readonly ISequenceService _seq;
    private readonly RepairCaseService _cases;
    private readonly RepairDeviceService _devices;
    private readonly NotificationService _notifications;
    private readonly ActivityWriter _activity;

    public OutsourcingService(IAppDbContext db, ICurrentUser current, IClock clock, ISequenceService seq,
        RepairCaseService cases, RepairDeviceService devices, NotificationService notifications, ActivityWriter activity)
    {
        _db = db;
        _current = current;
        _clock = clock;
        _seq = seq;
        _cases = cases;
        _devices = devices;
        _notifications = notifications;
        _activity = activity;
    }

    // ── Vendors ───────────────────────────────────────────────────────
    public async Task<PagedResult<VendorDto>> ListVendorsAsync(PageRequest page, CancellationToken ct = default)
    {
        var query = _db.OutsourcingVendors.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(page.Search))
        {
            var s = page.Search.Trim();
            query = query.Where(v => v.Code.Contains(s) || v.Name.Contains(s));
        }
        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(v => v.Code).Skip(page.Skip).Take(page.PageSize)
            .Select(v => new VendorDto(v.Id, v.Code, v.Name, v.ContactPerson, v.Phone, v.Email, v.Address,
                v.Specialty, v.IsActive, v.Note, v.Version))
            .ToListAsync(ct);
        return new PagedResult<VendorDto>(items, page.Page, page.PageSize, total);
    }

    public async Task<Guid> CreateVendorAsync(UpsertVendorRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Code)) throw AppException.Validation("廠商代碼為必填");
        if (await _db.OutsourcingVendors.AnyAsync(v => v.Code == request.Code, ct))
            throw AppException.Conflict("廠商代碼已存在", ErrorCodes.Duplicate);
        var vendor = new OutsourcingVendor
        {
            Code = request.Code.Trim(), Name = request.Name.Trim(), ContactPerson = request.ContactPerson,
            Phone = request.Phone, Email = request.Email, Address = request.Address,
            Specialty = request.Specialty, IsActive = request.IsActive, Note = request.Note,
        };
        _db.OutsourcingVendors.Add(vendor);
        await _db.SaveChangesAsync(ct);
        return vendor.Id;
    }

    public async Task UpdateVendorAsync(Guid id, UpsertVendorRequest request, CancellationToken ct = default)
    {
        var vendor = await _db.OutsourcingVendors.FirstOrDefaultAsync(v => v.Id == id, ct)
            ?? throw AppException.NotFound("找不到廠商");
        if (request.Version is { } version) Identity.Users.UserService.EnsureVersion(vendor.Version, version);
        vendor.Name = request.Name.Trim();
        vendor.ContactPerson = request.ContactPerson;
        vendor.Phone = request.Phone;
        vendor.Email = request.Email;
        vendor.Address = request.Address;
        vendor.Specialty = request.Specialty;
        vendor.IsActive = request.IsActive;
        vendor.Note = request.Note;
        await _db.SaveChangesAsync(ct);
    }

    // ── Orders ────────────────────────────────────────────────────────
    public async Task<PagedResult<OutsourcingOrderDto>> ListOrdersAsync(OrderFilter filter, CancellationToken ct = default)
    {
        var query = _db.OutsourcingOrders.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var s = filter.Search.Trim();
            query = query.Where(o => o.OutsourcingNo.Contains(s) || o.VendorNameSnapshot.Contains(s)
                || o.RepairCaseDevice!.RepairCase!.RepairReceiptNo.Contains(s));
        }
        if (!string.IsNullOrWhiteSpace(filter.Status) && Enum.TryParse<OutsourcingStatus>(filter.Status, true, out var st))
            query = query.Where(o => o.Status == st);
        if (filter.VendorId is { } vid) query = query.Where(o => o.VendorId == vid);
        if (filter.RepairCaseDeviceId is { } did) query = query.Where(o => o.RepairCaseDeviceId == did);
        if (filter.RepairCaseId is { } cid) query = query.Where(o => o.RepairCaseDevice!.RepairCaseId == cid);

        var today = _cases.Today();
        if (filter.Overdue == true)
            query = query.Where(o => o.ExpectedCompletionDate != null && o.ExpectedCompletionDate < today
                && o.Status != OutsourcingStatus.Completed && o.Status != OutsourcingStatus.Cancelled
                && o.Status != OutsourcingStatus.Returned);

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(o => o.CreatedAt)
            .Skip(filter.Skip).Take(filter.PageSize)
            .Select(o => ToDto(o, o.RepairCaseDevice!.RepairCase!.RepairReceiptNo, o.RepairCaseDevice!.SerialNumber, today))
            .ToListAsync(ct);
        return new PagedResult<OutsourcingOrderDto>(items, filter.Page, filter.PageSize, total);
    }

    public async Task<OutsourcingOrderDto> GetOrderAsync(Guid id, CancellationToken ct = default)
    {
        var o = await _db.OutsourcingOrders.AsNoTracking()
            .Include(x => x.RepairCaseDevice)!.ThenInclude(d => d!.RepairCase)
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw AppException.NotFound("找不到委外單");
        return ToDto(o, o.RepairCaseDevice!.RepairCase!.RepairReceiptNo, o.RepairCaseDevice!.SerialNumber, _cases.Today());
    }

    public async Task<Guid> CreateOrderAsync(CreateOrderRequest request, CancellationToken ct = default)
    {
        var device = await _devices.RequireDeviceAsync(request.RepairCaseDeviceId, ct, track: false);
        if (device.RepairStatus is not (DeviceRepairStatus.Received or DeviceRepairStatus.Repairing))
            throw AppException.Business("僅已收件或維修中的設備可建立委外單");
        if (await _db.OutsourcingOrders.AnyAsync(o => o.RepairCaseDeviceId == device.Id
                && o.Status != OutsourcingStatus.Completed && o.Status != OutsourcingStatus.Cancelled, ct))
            throw AppException.Business("此設備已有進行中的委外單（§13.3 單一資料來源）");

        var vendor = await _db.OutsourcingVendors.AsNoTracking().FirstOrDefaultAsync(v => v.Id == request.VendorId, ct)
            ?? throw AppException.NotFound("找不到委外廠商");

        var seq = await _seq.NextAsync($"outsourcing:{_cases.Today():yyyyMM}", ct);
        var order = new OutsourcingOrder
        {
            OutsourcingNo = $"OS-{_cases.Today():yyyyMM}-{seq:0000}",
            RepairCaseDeviceId = device.Id,
            VendorId = vendor.Id,
            VendorNameSnapshot = vendor.Name,
            VendorAddressSnapshot = vendor.Address,
            VendorContactSnapshot = vendor.ContactPerson,
            VendorPhoneSnapshot = vendor.Phone,
            OutsourcingDate = request.OutsourcingDate ?? _cases.Today(),
            ExpectedShipDate = request.ExpectedShipDate,
            ExpectedCompletionDate = request.ExpectedCompletionDate,
            Cost = request.Cost,
            LogisticsMethod = request.LogisticsMethod,
            TrackingNo = request.TrackingNo,
            FaultDescription = request.FaultDescription,
            Note = request.Note,
            Status = OutsourcingStatus.Draft,
        };
        _db.OutsourcingOrders.Add(order);
        _activity.Write("OutsourcingOrder", order.Id, "CREATED", $"建立委外單 {order.OutsourcingNo}（{vendor.Name}）");
        await _db.SaveChangesAsync(ct);
        return order.Id;
    }

    public async Task UpdateOrderAsync(Guid id, UpdateOrderRequest request, CancellationToken ct = default)
    {
        var order = await _db.OutsourcingOrders.FirstOrDefaultAsync(o => o.Id == id, ct)
            ?? throw AppException.NotFound("找不到委外單");
        Identity.Users.UserService.EnsureVersion(order.Version, request.Version);
        if (order.Status is OutsourcingStatus.Completed or OutsourcingStatus.Cancelled)
            throw AppException.Business("已完成或已取消的委外單不可修改");

        order.OutsourcingDate = request.OutsourcingDate;
        order.ExpectedShipDate = request.ExpectedShipDate;
        order.ExpectedCompletionDate = request.ExpectedCompletionDate;
        order.Cost = request.Cost;
        order.LogisticsMethod = request.LogisticsMethod;
        order.TrackingNo = request.TrackingNo;
        order.FaultDescription = request.FaultDescription;
        order.Note = request.Note;
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>送出委外單 (AR-003): order → SENT, device → OUTSOURCED, awaiting_vendor_return flag on.</summary>
    public async Task SendAsync(Guid id, CancellationToken ct = default)
    {
        var order = await RequireOrderAsync(id, ct);
        if (order.Status != OutsourcingStatus.Draft)
            throw AppException.Business("僅草稿委外單可送出");

        var device = await _db.RepairCaseDevices.FirstOrDefaultAsync(d => d.Id == order.RepairCaseDeviceId, ct)
            ?? throw AppException.NotFound("找不到設備");
        await _devices.RaiseEventAsync(device, DeviceWorkflow.Events.OutsourcingSent,
            $"委外單 {order.OutsourcingNo} 送出（{order.VendorNameSnapshot}）", checkRole: true, ct);

        order.Status = OutsourcingStatus.Sent;
        order.SentAt = _clock.UtcNow;
        device.RepairMethod = RepairMethod.Outsourced;
        device.AwaitingVendorReturn = true;

        _activity.Write("OutsourcingOrder", order.Id, "SENT", $"委外單 {order.OutsourcingNo} 已送出");
        await _db.SaveChangesAsync(ct);
        await _cases.RecomputeRollupAsync(device.RepairCaseId, ct);
    }

    /// <summary>Vendor progress note (SENT → VENDOR_REPAIRING / WAITING_RETURN).</summary>
    public async Task MarkProgressAsync(Guid id, string status, CancellationToken ct = default)
    {
        var order = await RequireOrderAsync(id, ct);
        var target = Enum.TryParse<OutsourcingStatus>(status, true, out var st) ? st
            : throw AppException.Validation("狀態無效");
        var allowed = (order.Status, target) switch
        {
            (OutsourcingStatus.Sent, OutsourcingStatus.VendorRepairing) => true,
            (OutsourcingStatus.Sent, OutsourcingStatus.WaitingReturn) => true,
            (OutsourcingStatus.VendorRepairing, OutsourcingStatus.WaitingReturn) => true,
            _ => false,
        };
        if (!allowed) throw new AppException(409, "STATE_TRANSITION_INVALID", $"委外單不允許 {order.Status} → {target}");
        order.Status = target;
        _activity.Write("OutsourcingOrder", order.Id, target.ToString().ToUpperInvariant(), $"委外進度：{target}");
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>委外回件 (AR-003): device back to REPAIRING + acceptance todo — or straight COMPLETED
    /// when accepted on receipt by the tech manager (§10.3).</summary>
    public async Task ReceiveAsync(Guid id, ReceiveOrderRequest request, CancellationToken ct = default)
    {
        var order = await RequireOrderAsync(id, ct);
        if (order.Status is not (OutsourcingStatus.Sent or OutsourcingStatus.VendorRepairing or OutsourcingStatus.WaitingReturn))
            throw AppException.Business("委外單狀態不允許回件");

        var device = await _db.RepairCaseDevices.FirstOrDefaultAsync(d => d.Id == order.RepairCaseDeviceId, ct)
            ?? throw AppException.NotFound("找不到設備");

        order.ReturnedAt = _clock.UtcNow;
        order.ActualCompletionDate = request.ActualCompletionDate ?? _cases.Today();
        if (request.Cost is { } cost) order.Cost = cost;
        order.VendorResult = request.VendorResult;
        order.IsOverdue = false;
        device.AwaitingVendorReturn = false;

        if (request.AcceptAsCompleted)
        {
            await _devices.RaiseEventAsync(device, DeviceWorkflow.Events.OutsourcingAcceptedComplete,
                $"委外回件即驗收完成（{order.OutsourcingNo}）", checkRole: true, ct);
            order.Status = OutsourcingStatus.Completed;
            device.ActualCompletionDate = order.ActualCompletionDate;
            device.RepairCompletedAt = _clock.UtcNow;
            if (string.IsNullOrWhiteSpace(device.RepairResult)) device.RepairResult = order.VendorResult;
        }
        else
        {
            await _devices.RaiseEventAsync(device, DeviceWorkflow.Events.OutsourcingReturned,
                $"委外回件，進入內部驗收（{order.OutsourcingNo}）", checkRole: true, ct);
            order.Status = OutsourcingStatus.Returned;
            // Acceptance todo for the assigned technician (AR-003).
            var user = await _notifications.UserForEmployeeAsync(device.RepairEmployeeId, ct);
            _notifications.Raise(user, "OUTSOURCING_RETURNED_ACCEPTANCE",
                $"委外回件待驗收：{order.OutsourcingNo}",
                $"序號 {device.SerialNumber} 委外回件，請進行內部驗收。",
                "RepairCaseDevice", device.Id);
        }

        _activity.Write("OutsourcingOrder", order.Id, "RETURNED", $"委外回件（{order.OutsourcingNo}）");
        await _db.SaveChangesAsync(ct);
        await _cases.RecomputeRollupAsync(device.RepairCaseId, ct);
    }

    public async Task CancelAsync(Guid id, CancelRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Reason)) throw AppException.Validation("必須填寫取消原因");
        var order = await RequireOrderAsync(id, ct);
        if (order.Status is OutsourcingStatus.Completed or OutsourcingStatus.Cancelled)
            throw AppException.Business("委外單已結束");

        var wasSent = order.Status != OutsourcingStatus.Draft;
        order.Status = OutsourcingStatus.Cancelled;
        order.Note = string.IsNullOrWhiteSpace(order.Note) ? $"取消：{request.Reason}" : $"{order.Note}\n取消：{request.Reason}";

        if (wasSent)
        {
            // Device returns to internal repairing when a live outsourcing is cancelled.
            var device = await _db.RepairCaseDevices.FirstOrDefaultAsync(d => d.Id == order.RepairCaseDeviceId, ct);
            if (device is { RepairStatus: DeviceRepairStatus.Outsourced })
            {
                await _devices.RaiseEventAsync(device, DeviceWorkflow.Events.OutsourcingReturned,
                    $"委外取消，設備轉回內部維修（{order.OutsourcingNo}）", checkRole: false, ct);
                device.AwaitingVendorReturn = false;
                device.RepairMethod = RepairMethod.Internal;
                await _cases.RecomputeRollupAsync(device.RepairCaseId, ct);
            }
        }

        _activity.Write("OutsourcingOrder", order.Id, "CANCELLED", $"委外取消：{request.Reason}");
        await _db.SaveChangesAsync(ct);
    }

    private async Task<OutsourcingOrder> RequireOrderAsync(Guid id, CancellationToken ct)
        => await _db.OutsourcingOrders.FirstOrDefaultAsync(o => o.Id == id, ct)
           ?? throw AppException.NotFound("找不到委外單");

    private static OutsourcingOrderDto ToDto(OutsourcingOrder o, string receiptNo, string serial, DateOnly today) => new(
        o.Id, o.OutsourcingNo, o.RepairCaseDeviceId, receiptNo, serial, o.VendorId, o.VendorNameSnapshot,
        o.VendorContactSnapshot, o.VendorPhoneSnapshot, o.VendorAddressSnapshot, o.OutsourcingDate,
        o.ExpectedShipDate, o.ExpectedCompletionDate, o.ActualCompletionDate, o.Cost, o.LogisticsMethod,
        o.TrackingNo, o.FaultDescription, o.VendorResult, o.Note, o.Status.ToString(), o.SentAt, o.ReturnedAt,
        o.ExpectedCompletionDate is { } due && due < today
            && o.Status is not (OutsourcingStatus.Completed or OutsourcingStatus.Cancelled or OutsourcingStatus.Returned),
        o.Version);
}
