using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Notifications;
using Mrms.Domain.CustomerContract;
using Mrms.Domain.Enums;

namespace Mrms.Application.CustomerContract;

public sealed record ContractVersionDto(Guid Id, int VersionNo, DateOnly? StartDate, DateOnly? EndDate,
    string? CoverageSummary, string? Terms, string? ChangeReason, DateTimeOffset CreatedAt);

public sealed record ContractDto(Guid Id, string ContractNo, Guid CustomerId, string CustomerName, string Name,
    string Status, DateOnly? StartDate, DateOnly? EndDate, Guid? OwnerEmployeeId, int CurrentVersionNo,
    string? Note, IReadOnlyList<ContractVersionDto> Versions, int Version);

public sealed record CreateContractRequest(Guid CustomerId, string ContractNo, string Name, DateOnly? StartDate,
    DateOnly? EndDate, Guid? OwnerEmployeeId, string? CoverageSummary, string? Terms, string? Note);

public sealed record UpdateContractRequest(string Name, string Status, DateOnly? StartDate, DateOnly? EndDate,
    Guid? OwnerEmployeeId, string? Note, string? CoverageSummary, string? Terms, string? ChangeReason, int Version);

public sealed class ContractFilter : PageRequest
{
    public Guid? CustomerId { get; set; }
    public string? Status { get; set; }
    public bool? ExpiringSoon { get; set; }
}

/// <summary>Contract master. Term/content changes append a ContractVersion (audited, §18.3).</summary>
public class ContractService
{
    private readonly IAppDbContext _db;
    private readonly IClock _clock;
    private readonly ActivityWriter _activity;

    public ContractService(IAppDbContext db, IClock clock, ActivityWriter activity)
    {
        _db = db;
        _clock = clock;
        _activity = activity;
    }

    public async Task<PagedResult<ContractDto>> ListAsync(ContractFilter filter, CancellationToken ct = default)
    {
        var query = _db.Contracts.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var s = filter.Search.Trim();
            query = query.Where(c => c.ContractNo.Contains(s) || c.Name.Contains(s) || c.Customer!.Name.Contains(s));
        }
        if (filter.CustomerId is { } cid) query = query.Where(c => c.CustomerId == cid);
        if (!string.IsNullOrWhiteSpace(filter.Status) && Enum.TryParse<ContractStatus>(filter.Status, true, out var st))
            query = query.Where(c => c.Status == st);
        if (filter.ExpiringSoon == true)
        {
            var today = DateOnly.FromDateTime(_clock.UtcNow.UtcDateTime);
            var horizon = today.AddDays(30);
            query = query.Where(c => c.Status == ContractStatus.Active && c.EndDate != null
                && c.EndDate >= today && c.EndDate <= horizon);
        }

        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(c => c.CreatedAt)
            .Skip(filter.Skip).Take(filter.PageSize)
            .Select(c => new ContractDto(c.Id, c.ContractNo, c.CustomerId, c.Customer!.Name, c.Name,
                c.Status.ToString(), c.StartDate, c.EndDate, c.OwnerEmployeeId, c.CurrentVersionNo, c.Note,
                new List<ContractVersionDto>(), c.Version))
            .ToListAsync(ct);
        return new PagedResult<ContractDto>(items, filter.Page, filter.PageSize, total);
    }

    public async Task<ContractDto> GetAsync(Guid id, CancellationToken ct = default)
    {
        var c = await _db.Contracts.AsNoTracking()
            .Include(x => x.Customer)
            .Include(x => x.Versions.OrderByDescending(v => v.VersionNo))
            .FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw AppException.NotFound("找不到合約");
        return new ContractDto(c.Id, c.ContractNo, c.CustomerId, c.Customer!.Name, c.Name, c.Status.ToString(),
            c.StartDate, c.EndDate, c.OwnerEmployeeId, c.CurrentVersionNo, c.Note,
            c.Versions.Select(v => new ContractVersionDto(v.Id, v.VersionNo, v.StartDate, v.EndDate,
                v.CoverageSummary, v.Terms, v.ChangeReason, v.CreatedAt)).ToList(),
            c.Version);
    }

    public async Task<Guid> CreateAsync(CreateContractRequest request, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.ContractNo)) throw AppException.Validation("合約編號為必填");
        if (await _db.Contracts.AnyAsync(c => c.ContractNo == request.ContractNo, ct))
            throw AppException.Conflict("合約編號已存在", ErrorCodes.Duplicate);
        if (!await _db.Customers.AnyAsync(c => c.Id == request.CustomerId, ct))
            throw AppException.Validation("客戶不存在");

        var contract = new Contract
        {
            ContractNo = request.ContractNo.Trim(),
            CustomerId = request.CustomerId,
            Name = request.Name.Trim(),
            Status = ContractStatus.Active,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            OwnerEmployeeId = request.OwnerEmployeeId,
            CurrentVersionNo = 1,
            Note = request.Note,
        };
        _db.Contracts.Add(contract);
        _db.ContractVersions.Add(new ContractVersion
        {
            ContractId = contract.Id,
            VersionNo = 1,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            CoverageSummary = request.CoverageSummary,
            Terms = request.Terms,
            ChangeReason = "初版",
        });
        _activity.Write("Contract", contract.Id, "CREATED", $"建立合約 {contract.ContractNo}");
        await _db.SaveChangesAsync(ct);
        return contract.Id;
    }

    /// <summary>Header/term updates. Term-affecting changes append a new version (§18.3 合約版本).</summary>
    public async Task UpdateAsync(Guid id, UpdateContractRequest request, CancellationToken ct = default)
    {
        var contract = await _db.Contracts.FirstOrDefaultAsync(c => c.Id == id, ct)
            ?? throw AppException.NotFound("找不到合約");
        Identity.Users.UserService.EnsureVersion(contract.Version, request.Version);

        var termsChanged = contract.StartDate != request.StartDate || contract.EndDate != request.EndDate
            || request.CoverageSummary is not null || request.Terms is not null;

        contract.Name = request.Name.Trim();
        if (Enum.TryParse<ContractStatus>(request.Status, true, out var status)) contract.Status = status;
        contract.StartDate = request.StartDate;
        contract.EndDate = request.EndDate;
        contract.OwnerEmployeeId = request.OwnerEmployeeId;
        contract.Note = request.Note;

        if (termsChanged)
        {
            contract.CurrentVersionNo += 1;
            _db.ContractVersions.Add(new ContractVersion
            {
                ContractId = contract.Id,
                VersionNo = contract.CurrentVersionNo,
                StartDate = request.StartDate,
                EndDate = request.EndDate,
                CoverageSummary = request.CoverageSummary,
                Terms = request.Terms,
                ChangeReason = request.ChangeReason ?? "條款修訂",
            });
            _activity.Write("Contract", contract.Id, "NEW_VERSION", $"合約條款修訂 v{contract.CurrentVersionNo}");
        }
        await _db.SaveChangesAsync(ct);
    }
}
