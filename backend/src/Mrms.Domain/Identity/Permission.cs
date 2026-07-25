using Mrms.Domain.Common;
using Mrms.Domain.Enums;

namespace Mrms.Domain.Identity;

/// <summary>A single (module, action) capability. <see cref="Code"/> is the canonical "Module.Action" string.</summary>
public class Permission : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public PermissionModule Module { get; set; }
    public PermissionAction Action { get; set; }
    public string? Description { get; set; }
    public bool IsSystem { get; set; }

    public ICollection<RolePermission> RolePermissions { get; set; } = new List<RolePermission>();
}
