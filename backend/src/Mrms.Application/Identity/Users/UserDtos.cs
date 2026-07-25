namespace Mrms.Application.Identity.Users;

public sealed record UserListItemDto(
    Guid Id,
    string Username,
    string DisplayName,
    string? Email,
    bool IsActive,
    bool MustChangePassword,
    Guid? DepartmentId,
    string? DepartmentName,
    IReadOnlyList<string> Roles,
    DateTimeOffset? LastLoginAt);

public sealed record CreateUserRequest(
    string Username,
    string Password,
    string DisplayName,
    string? Email,
    Guid? DepartmentId,
    Guid? EmployeeId,
    IReadOnlyList<Guid>? RoleIds);

public sealed record UpdateUserRequest(
    string DisplayName,
    string? Email,
    Guid? DepartmentId,
    Guid? EmployeeId,
    bool IsActive,
    int Version);

public sealed record AssignRolesRequest(IReadOnlyList<Guid> RoleIds);
