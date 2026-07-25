using Mrms.Domain.Common;

namespace Mrms.Domain.Identity;

/// <summary>A staff member (HR identity). A <see cref="User"/> is the login account that may map to one Employee.</summary>
public class Employee : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public Guid? DepartmentId { get; set; }
    public Department? Department { get; set; }
    public string? Title { get; set; }
    public string? Email { get; set; }
    public string? Phone { get; set; }
    public bool IsActive { get; set; } = true;
}
