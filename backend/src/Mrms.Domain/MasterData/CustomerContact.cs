using Mrms.Domain.Common;

namespace Mrms.Domain.MasterData;

/// <summary>A contact person belonging to a customer.</summary>
public class CustomerContact : AuditableEntity
{
    public Guid CustomerId { get; set; }
    public Customer? Customer { get; set; }
    public string Name { get; set; } = string.Empty;
    public string? Title { get; set; }
    public string? Phone { get; set; }
    public string? Email { get; set; }
    public bool IsPrimary { get; set; }
}
