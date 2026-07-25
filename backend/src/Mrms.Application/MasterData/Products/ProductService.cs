using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Identity.Users;
using Mrms.Domain.MasterData;

namespace Mrms.Application.MasterData.Products;

public sealed record ProductDto(Guid Id, string Code, string Name, string? Model, string? Brand, string? Category,
    string? Specification, bool IsActive, string? Note, int Version);
public sealed record CreateProductRequest(string Code, string Name, string? Model, string? Brand, string? Category, string? Specification, string? Note);
public sealed record UpdateProductRequest(string Name, string? Model, string? Brand, string? Category, string? Specification, bool IsActive, string? Note, int Version);

public class ProductService
{
    private readonly IAppDbContext _db;
    public ProductService(IAppDbContext db) => _db = db;

    public async Task<PagedResult<ProductDto>> ListAsync(PageRequest page, CancellationToken ct = default)
    {
        var query = _db.Products.AsNoTracking().Where(p => !p.IsDeleted);
        if (!string.IsNullOrWhiteSpace(page.Search))
        {
            var s = page.Search.Trim();
            query = query.Where(p => p.Code.Contains(s) || p.Name.Contains(s) || (p.Model != null && p.Model.Contains(s)));
        }
        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(p => p.Code).Skip(page.Skip).Take(page.PageSize)
            .Select(p => Map(p)).ToListAsync(ct);
        return new PagedResult<ProductDto>(items, page.Page, page.PageSize, total);
    }

    public async Task<ProductDto> GetAsync(Guid id, CancellationToken ct = default)
        => await _db.Products.AsNoTracking().Where(p => p.Id == id && !p.IsDeleted).Select(p => Map(p)).FirstOrDefaultAsync(ct)
           ?? throw AppException.NotFound("找不到產品");

    public async Task<Guid> CreateAsync(CreateProductRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.Code)) throw AppException.Validation("產品代碼為必填");
        if (await _db.Products.AnyAsync(p => p.Code == request.Code && !p.IsDeleted, ct))
            throw AppException.Conflict("產品代碼已存在", ErrorCodes.Duplicate);
        var product = new Product
        {
            Code = request.Code.Trim(), Name = request.Name.Trim(), Model = request.Model, Brand = request.Brand,
            Category = request.Category, Specification = request.Specification, Note = request.Note,
        };
        _db.Products.Add(product);
        await _db.SaveChangesAsync(ct);
        return product.Id;
    }

    public async Task UpdateAsync(Guid id, UpdateProductRequest request, CancellationToken ct = default)
    {
        var product = await _db.Products.FirstOrDefaultAsync(p => p.Id == id && !p.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到產品");
        UserService.EnsureVersion(product.Version, request.Version);
        product.Name = request.Name.Trim();
        product.Model = request.Model;
        product.Brand = request.Brand;
        product.Category = request.Category;
        product.Specification = request.Specification;
        product.IsActive = request.IsActive;
        product.Note = request.Note;
        await _db.SaveChangesAsync(ct);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct = default)
    {
        var product = await _db.Products.FirstOrDefaultAsync(p => p.Id == id && !p.IsDeleted, ct)
            ?? throw AppException.NotFound("找不到產品");
        product.IsDeleted = true;
        await _db.SaveChangesAsync(ct);
    }

    private static ProductDto Map(Product p) => new(
        p.Id, p.Code, p.Name, p.Model, p.Brand, p.Category, p.Specification, p.IsActive, p.Note, p.Version);
}
