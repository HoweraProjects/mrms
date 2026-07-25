using Mrms.Domain.Common;

namespace Mrms.Domain.Identity;

/// <summary>Grant of a permission to a role.</summary>
public class RolePermission : Entity
{
    public Guid RoleId { get; set; }
    public Role? Role { get; set; }
    public Guid PermissionId { get; set; }
    public Permission? Permission { get; set; }
    public bool IsSystemSeed { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? CreatedBy { get; set; }
}
