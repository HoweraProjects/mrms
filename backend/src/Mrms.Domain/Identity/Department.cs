using Mrms.Domain.Common;

namespace Mrms.Domain.Identity;

/// <summary>Organisational unit. Supports a self-referencing hierarchy (parent/child).</summary>
public class Department : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid? ParentId { get; set; }
    public Department? Parent { get; set; }
    public ICollection<Department> Children { get; set; } = new List<Department>();
    public bool IsActive { get; set; } = true;
    public bool IsSystem { get; set; }
}
