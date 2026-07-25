using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Domain.MasterData;

namespace Mrms.Application.MasterData.Devices;

public sealed record DeviceMasterDto(Guid Id, Guid ProductId, string? ProductName, Guid? CustomerId,
    string? CustomerName, string SerialNumber, DateOnly? PurchasedDate, DateOnly? WarrantyStart,
    DateOnly? WarrantyEnd, string? Location, bool IsActive, string? Note, int Version);

public sealed record UpsertDeviceRequest(Guid ProductId, Guid? CustomerId, string SerialNumber,
    DateOnly? PurchasedDate, DateOnly? WarrantyStart, DateOnly? WarrantyEnd, string? Location, string? Note,
    bool IsActive = true, int? Version = null);

/// <summary>Device history entry — repair rows for this serial across all cases (設備履歷).</summary>
public sealed record DeviceHistoryDto(Guid RepairCaseDeviceId, Guid RepairCaseId, string RepairReceiptNo,
    DateOnly ReceivedDate, string CustomerName, string RepairStatus, string? FailureCause, string? RepairResult,
    DateOnly? ActualCompletionDate);

public class DeviceService
{
    private readonly IAppDbContext _db;
    public DeviceService(IAppDbContext db) => _db = db;

    public async Task<PagedResult<DeviceMasterDto>> ListAsync(PageRequest page, Guid? customerId = null, CancellationToken ct = default)
    {
        var query = _db.Devices.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(page.Search))
        {
            var ns = SerialNumber.Normalize(page.Search);
            var s = page.Search.Trim();
            query = query.Where(d => d.NormalizedSerialNumber.Contains(ns)
                || d.Product!.Name.Contains(s) || (d.Customer != null && d.Customer.Name.Contains(s)));
        }
        if (customerId is { } cid) query = query.Where(d => d.CustomerId == cid);

        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(d => d.SerialNumber).Skip(page.Skip).Take(page.PageSize)
            .Select(d => Map(d)).ToListAsync(ct);
        return new PagedResult<DeviceMasterDto>(items, page.Page, page.PageSize, total);
    }

    public async Task<DeviceMasterDto> GetAsync(Guid id, CancellationToken ct = default)
        => await _db.Devices.AsNoTracking().Where(d => d.Id == id).Select(d => Map(d)).FirstOrDefaultAsync(ct)
           ?? throw AppException.NotFound("找不到設備");

    public async Task<Guid> CreateAsync(UpsertDeviceRequest request, CancellationToken ct = default)
    {
        var normalized = SerialNumber.Normalize(request.SerialNumber);
        if (normalized.Length == 0) throw AppException.Validation("序號為必填");
        if (await _db.Devices.AnyAsync(d => d.NormalizedSerialNumber == normalized, ct))
            throw AppException.Conflict("此序號已存在於設備主檔", ErrorCodes.Duplicate);

        var device = new Device
        {
            ProductId = request.ProductId,
            CustomerId = request.CustomerId,
            SerialNumber = SerialNumber.Display(request.SerialNumber),
            NormalizedSerialNumber = normalized,
            PurchasedDate = request.PurchasedDate,
            WarrantyStart = request.WarrantyStart,
            WarrantyEnd = request.WarrantyEnd,
            Location = request.Location,
            Note = request.Note,
        };
        _db.Devices.Add(device);
        await _db.SaveChangesAsync(ct);
        return device.Id;
    }

    public async Task UpdateAsync(Guid id, UpsertDeviceRequest request, CancellationToken ct = default)
    {
        var device = await _db.Devices.FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw AppException.NotFound("找不到設備");
        if (request.Version is { } version) Identity.Users.UserService.EnsureVersion(device.Version, version);

        var normalized = SerialNumber.Normalize(request.SerialNumber);
        if (normalized != device.NormalizedSerialNumber)
        {
            if (await _db.Devices.AnyAsync(d => d.Id != id && d.NormalizedSerialNumber == normalized, ct))
                throw AppException.Conflict("此序號已存在於設備主檔", ErrorCodes.Duplicate);
            device.SerialNumber = SerialNumber.Display(request.SerialNumber);
            device.NormalizedSerialNumber = normalized;
        }
        device.ProductId = request.ProductId;
        device.CustomerId = request.CustomerId;
        device.PurchasedDate = request.PurchasedDate;
        device.WarrantyStart = request.WarrantyStart;
        device.WarrantyEnd = request.WarrantyEnd;
        device.Location = request.Location;
        device.Note = request.Note;
        device.IsActive = request.IsActive;
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>FR-DEV-003: devices with business history are never hard-deleted (soft only).</summary>
    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var device = await _db.Devices.FirstOrDefaultAsync(d => d.Id == id, ct)
            ?? throw AppException.NotFound("找不到設備");
        device.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
    }

    /// <summary>設備履歷 — every repair row for this serial across all cases.</summary>
    public async Task<IReadOnlyList<DeviceHistoryDto>> HistoryAsync(Guid id, CancellationToken ct = default)
    {
        var normalized = await _db.Devices.AsNoTracking().Where(d => d.Id == id)
            .Select(d => d.NormalizedSerialNumber).FirstOrDefaultAsync(ct)
            ?? throw AppException.NotFound("找不到設備");

        return await _db.RepairCaseDevices.AsNoTracking()
            .Where(r => r.NormalizedSerialNumber == normalized)
            .OrderByDescending(r => r.CreatedAt)
            .Select(r => new DeviceHistoryDto(r.Id, r.RepairCaseId, r.RepairCase!.RepairReceiptNo,
                r.RepairCase!.ReceivedDate, r.RepairCase!.Customer!.Name, r.RepairStatus.ToString(),
                r.FailureCause, r.RepairResult, r.ActualCompletionDate))
            .ToListAsync(ct);
    }

    private static DeviceMasterDto Map(Device d) => new(
        d.Id, d.ProductId, d.Product != null ? d.Product.Name : null, d.CustomerId,
        d.Customer != null ? d.Customer.Name : null, d.SerialNumber, d.PurchasedDate, d.WarrantyStart,
        d.WarrantyEnd, d.Location, d.IsActive, d.Note, d.Version);
}
