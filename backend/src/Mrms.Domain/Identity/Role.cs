using Mrms.Domain.Common;
using Mrms.Domain.Enums;

namespace Mrms.Domain.Identity;

/// <summary>A named set of permissions with a default data scope (SRS §4.1 / §4.2).</summary>
public class Role : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Description { get; set; }

    /// <summary>Default data-visibility scope granted to holders of this role.</summary>
    public DataScope DataScope { get; set; } = DataScope.Self;

    /// <summary>System roles are seeded and cannot be deleted.</summary>
    public bool IsSystem { get; set; }

    public ICollection<RolePermission> RolePermissions { get; set; } = new List<RolePermission>();
    public ICollection<UserRole> UserRoles { get; set; } = new List<UserRole>();
}
