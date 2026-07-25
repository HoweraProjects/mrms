using Mrms.Domain.Common;

namespace Mrms.Domain.MasterData;

/// <summary>Customer master record.</summary>
public class Customer : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? TaxId { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public string? Address { get; set; }

    /// <summary>Owning salesperson/employee — used by the ASSIGNED_CUSTOMERS data scope.</summary>
    public Guid? OwnerEmployeeId { get; set; }

    public bool IsActive { get; set; } = true;
    public string? Note { get; set; }

    public ICollection<CustomerContact> Contacts { get; set; } = new List<CustomerContact>();
}
