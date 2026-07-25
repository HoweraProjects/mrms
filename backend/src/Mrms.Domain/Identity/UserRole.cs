using Mrms.Domain.Common;

namespace Mrms.Domain.Identity;

/// <summary>Assignment of a role to a user (multi-role supported, SRS §2.4).</summary>
public class UserRole : Entity
{
    public Guid UserId { get; set; }
    public User? User { get; set; }
    public Guid RoleId { get; set; }
    public Role? Role { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? CreatedBy { get; set; }
}
