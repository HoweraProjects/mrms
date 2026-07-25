using Mrms.Domain.Common;
using Mrms.Domain.Enums;
using Mrms.Domain.MasterData;

namespace Mrms.Domain.CustomerContract;

/// <summary>Maintenance contract with a customer. Content changes create new versions (§18.3 合約版本).</summary>
public class Contract : AuditableEntity
{
    public string ContractNo { get; set; } = string.Empty;
    public Guid CustomerId { get; set; }
    public Customer? Customer { get; set; }
    public string Name { get; set; } = string.Empty;
    public ContractStatus Status { get; set; } = ContractStatus.Draft;
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public Guid? OwnerEmployeeId { get; set; }
    public int CurrentVersionNo { get; set; } = 1;
    public string? Note { get; set; }

    public ICollection<ContractVersion> Versions { get; set; } = new List<ContractVersion>();
}

/// <summary>An immutable snapshot of contract terms. Edits after activation append a new version.</summary>
public class ContractVersion : AuditableEntity
{
    public Guid ContractId { get; set; }
    public Contract? Contract { get; set; }
    public int VersionNo { get; set; }
    public DateOnly? StartDate { get; set; }
    public DateOnly? EndDate { get; set; }
    public string? CoverageSummary { get; set; }
    public string? Terms { get; set; }
    public string? ChangeReason { get; set; }
}
