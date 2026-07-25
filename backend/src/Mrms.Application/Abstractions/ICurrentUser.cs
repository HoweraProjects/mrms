using Mrms.Domain.Enums;

namespace Mrms.Application.Abstractions;

/// <summary>Ambient information about the caller, resolved from the JWT for the current request.</summary>
public interface ICurrentUser
{
    Guid? UserId { get; }
    string? Username { get; }
    Guid? DepartmentId { get; }
    bool IsAuthenticated { get; }

    IReadOnlyCollection<string> Roles { get; }
    IReadOnlyCollection<string> Permissions { get; }

    /// <summary>The broadest data scope across the caller's roles.</summary>
    DataScope DataScope { get; }

    string? IpAddress { get; }
    string? UserAgent { get; }

    bool HasPermission(string code);
}
