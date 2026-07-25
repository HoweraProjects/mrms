using System.Security.Claims;
using Mrms.Application.Abstractions;
using Mrms.Application.Security;
using Mrms.Domain.Enums;

namespace Mrms.Api.Common;

/// <summary>Resolves <see cref="ICurrentUser"/> from the JWT claims on the current HTTP request.</summary>
public sealed class CurrentUser : ICurrentUser
{
    private readonly IHttpContextAccessor _accessor;

    public CurrentUser(IHttpContextAccessor accessor) => _accessor = accessor;

    private ClaimsPrincipal? Principal => _accessor.HttpContext?.User;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated ?? false;

    public Guid? UserId =>
        Guid.TryParse(Principal?.FindFirstValue("sub") ?? Principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            ? id : null;

    public string? Username => Principal?.FindFirstValue("unique_name") ?? Principal?.Identity?.Name;

    public Guid? DepartmentId =>
        Guid.TryParse(Principal?.FindFirstValue(MrmsClaims.DepartmentId), out var id) ? id : null;

    public IReadOnlyCollection<string> Roles =>
        Principal?.FindAll(MrmsClaims.Role).Select(c => c.Value).ToArray() ?? Array.Empty<string>();

    public IReadOnlyCollection<string> Permissions =>
        Principal?.FindAll(MrmsClaims.Permission).Select(c => c.Value).ToArray() ?? Array.Empty<string>();

    public DataScope DataScope =>
        Enum.TryParse<DataScope>(Principal?.FindFirstValue(MrmsClaims.DataScope), out var s) ? s : DataScope.Self;

    public string? IpAddress => _accessor.HttpContext?.Connection.RemoteIpAddress?.ToString();

    public string? UserAgent => _accessor.HttpContext?.Request.Headers.UserAgent.ToString();

    public bool HasPermission(string code) =>
        Principal?.FindAll(MrmsClaims.Permission).Any(c => c.Value == code) ?? false;
}
