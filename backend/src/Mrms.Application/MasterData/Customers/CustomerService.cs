using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Identity.Users;
using Mrms.Domain.MasterData;

namespace Mrms.Application.MasterData.Customers;

public sealed record CustomerDto(Guid Id, string Code, string Name, string? TaxId, string? Phone, string? Email,
    string? Address, bool IsActive, string? Note, int Version);
public sealed record CreateCustomerRequest(string Code, string Name, string? TaxId, string? Phone, string? Email, string? Address, string? Note);
public sealed record UpdateCustomerRequest(string Name, string? TaxId, string? Phone, string? Email, string? Address, bool IsActive, string? Note, int Version);

public class CustomerService
{
    private readonly IAppDbContext _db;
    public CustomerService(IAppDbContext db) => _db = db;

    public async Task<PagedResult<CustomerDto>> ListAsync(PageRequest page, CancellationToken ct = default)
    {
        var query = _db.Customers.AsNoTracking().Where(c => !c.IsDeleted);
        if (!string.IsNullOrWhiteSpace(page.Search))
        {
            var s = page.Search.Trim();
            query = query.Where(c => c.Code.Contains(s) || c.Name.Contains(s) || (c.TaxId != null && c.TaxId.Contains(s)));
        }
        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(c => c.Code).Skip(page.Skip).Take(page.PageSize)
            .Select(c => Map(c)).ToListAsync(ct);
        return new PagedResult<CustomerDto>(items, page.Page, page.PageSize, total);
    }

    public async Task<CustomerDto> GetAsync(Guid id, CancellationToken ct = default)
        => await _db.Customers.AsNoTracking().Where(c => c.Id == id && !c.IsDeleted).Select(c => Map(c)).FirstOrDefaultAsync(ct)
           ?? throw AppException.NotFound("找不到客戶");

    public async Task<Guid> CreateAsync(CreateCustomerRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Code)) throw AppException.Validation("客戶代碼為必填");
        if (await _db.Customers.AnyAsync(c => c.Code == request.Code && !c.IsDeleted, ct))
            throw AppException.Conflict("客戶代碼已存在", ErrorCodes.Duplicate);
        var customer = new Customer
        {
            Code = request.Code.Trim(), Name = request.Name.Trim(), TaxId = request.TaxId,
            Phone = request.Phone, Email = request.Email, Address = request.Address, Note = request.Note,
        };
        _db.Customers.Add(customer);
        await _db.SaveChangesAsync(ct);
        return customer.Id;
    }

    public async Task UpdateAsync(Guid id, UpdateCustomerRequest request, CancellationToken ct = default)
    {
        var customer = await _db.Customers.FirstOrDefaultAsync(c => c.Id == id && !c.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到客戶");
        UserService.EnsureVersion(customer.Version, request.Version);
        customer.Name = request.Name.Trim();
        customer.TaxId = request.TaxId;
        customer.Phone = request.Phone;
        customer.Email = request.Email;
        customer.Address = request.Address;
        customer.IsActive = request.IsActive;
        customer.Note = request.Note;
        await _db.SaveChangesAsync(ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var customer = await _db.Customers.FirstOrDefaultAsync(c => c.Id == id && !c.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到客戶");
        customer.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
    }

    private static CustomerDto Map(Customer c) => new(
        c.Id, c.Code, c.Name, c.TaxId, c.Phone, c.Email, c.Address, c.IsActive, c.Note, c.Version);
}
