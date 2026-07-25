using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using Mrms.Application.Abstractions;
using Mrms.Application.Security;
using Mrms.Domain.Identity;

namespace Mrms.Infrastructure.Identity;

public class JwtTokenService : ITokenService
{
    private readonly JwtOptions _jwt;
    private readonly SecurityOptions _security;
    private readonly IClock _clock;

    public JwtTokenService(JwtOptions jwt, SecurityOptions security, IClock clock)
    {
        _jwt = jwt;
        _security = security;
        _clock = clock;
    }

    public AccessToken CreateAccessToken(User user, IEnumerable<string> roles, IEnumerable<string> permissions, string dataScope)
    {
        var expires = _clock.UtcNow.AddMinutes(_security.AccessTokenMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
            new(JwtRegisteredClaimNames.UniqueName, user.Username),
            new(MrmsClaims.DataScope, dataScope),
        };
        if (user.DepartmentId is { } dept)
            claims.Add(new Claim(MrmsClaims.DepartmentId, dept.ToString()));
        claims.AddRange(roles.Select(r => new Claim(MrmsClaims.Role, r)));
        claims.AddRange(permissions.Select(p => new Claim(MrmsClaims.Permission, p)));

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_jwt.SigningKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _jwt.Issuer,
            audience: _jwt.Audience,
            claims: claims,
            notBefore: _clock.UtcNow.UtcDateTime,
            expires: expires.UtcDateTime,
            signingCredentials: creds);

        var jwt = new JwtSecurityTokenHandler().WriteToken(token);
        return new AccessToken(jwt, expires);
    }

    public string CreateRefreshToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(48);
        return Convert.ToBase64String(bytes);
    }

    public string HashRefreshToken(string rawToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawToken));
        return Convert.ToHexString(bytes);
    }
}
