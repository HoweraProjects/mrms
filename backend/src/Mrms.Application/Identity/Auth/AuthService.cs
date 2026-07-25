using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Security;
using Mrms.Domain.Enums;
using Mrms.Domain.Identity;

namespace Mrms.Application.Identity.Auth;

/// <summary>Authentication: login (with lockout), refresh-token rotation, logout, change-password, profile.</summary>
public class AuthService
{
    private readonly IAppDbContext _db;
    private readonly IPasswordHasher _hasher;
    private readonly ITokenService _tokens;
    private readonly UserAccessService _access;
    private readonly IClock _clock;
    private readonly SecurityOptions _options;
    private readonly ICurrentUser _current;

    public AuthService(
        IAppDbContext db,
        IPasswordHasher hasher,
        ITokenService tokens,
        UserAccessService access,
        IClock clock,
        SecurityOptions options,
        ICurrentUser current)
    {
        _db = db;
        _hasher = hasher;
        _tokens = tokens;
        _access = access;
        _clock = clock;
        _options = options;
        _current = current;
    }

    public async Task<TokenResponse> LoginAsync(LoginRequest request, CancellationToken ct = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(
            u => u.Username == request.Username && !u.IsDeleted, ct);

        // Uniform failure message; do not reveal which of username/password is wrong.
        if (user is null)
            throw new AppException(401, ErrorCodes.InvalidCredentials, "帳號或密碼錯誤");

        if (user.LockedUntil is { } locked && locked > _clock.UtcNow)
            throw new AppException(423, ErrorCodes.AccountLocked, "帳號已鎖定，請稍後再試");

        if (!user.IsActive)
            throw AppException.Forbidden("帳號已停用");

        if (!_hasher.Verify(user.PasswordHash, request.Password))
        {
            user.FailedLoginCount++;
            if (user.FailedLoginCount >= _options.MaxFailedLogins)
            {
                user.LockedUntil = _clock.UtcNow.AddMinutes(_options.LockoutMinutes);
                user.FailedLoginCount = 0;
            }
            await _db.SaveChangesAsync(ct);
            throw new AppException(401, ErrorCodes.InvalidCredentials, "帳號或密碼錯誤");
        }

        user.FailedLoginCount = 0;
        user.LockedUntil = null;
        user.LastLoginAt = _clock.UtcNow;

        var response = await IssueAsync(user, ct);
        await _db.SaveChangesAsync(ct);
        return response;
    }

    public async Task<TokenResponse> RefreshAsync(RefreshRequest request, CancellationToken ct = default)
    {
        var hash = _tokens.HashRefreshToken(request.RefreshToken);
        var token = await _db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct)
            ?? throw AppException.Unauthenticated("Refresh token 無效");

        if (token.RevokedAt is not null || token.ExpiresAt <= _clock.UtcNow)
            throw AppException.Unauthenticated("Refresh token 已失效");

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == token.UserId && !u.IsDeleted && u.IsActive, ct)
            ?? throw AppException.Unauthenticated("帳號不存在或已停用");

        // Rotate: revoke the presented token and issue a fresh pair.
        token.RevokedAt = _clock.UtcNow;
        var response = await IssueAsync(user, ct, replacedFrom: token);
        await _db.SaveChangesAsync(ct);
        return response;
    }

    public async Task LogoutAsync(LogoutRequest request, CancellationToken ct = default)
    {
        var hash = _tokens.HashRefreshToken(request.RefreshToken);
        var token = await _db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (token is { RevokedAt: null })
        {
            token.RevokedAt = _clock.UtcNow;
            await _db.SaveChangesAsync(ct);
        }
    }

    public async Task ChangePasswordAsync(ChangePasswordRequest request, CancellationToken ct = default)
    {
        var userId = _current.UserId ?? throw AppException.Unauthenticated();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted, ct)
            ?? throw AppException.Unauthenticated();

        if (!_hasher.Verify(user.PasswordHash, request.CurrentPassword))
            throw AppException.Validation("目前密碼不正確");

        if (request.NewPassword.Length < 8)
            throw AppException.Validation("新密碼至少需 8 碼");

        user.PasswordHash = _hasher.Hash(request.NewPassword);
        user.MustChangePassword = false;
        user.PasswordChangedAt = _clock.UtcNow;

        // Revoke all active refresh tokens on password change.
        var active = await _db.RefreshTokens
            .Where(t => t.UserId == user.Id && t.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var t in active) t.RevokedAt = _clock.UtcNow;

        await _db.SaveChangesAsync(ct);
    }

    public async Task<UserProfileDto> GetProfileAsync(CancellationToken ct = default)
    {
        var userId = _current.UserId ?? throw AppException.Unauthenticated();
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted, ct)
            ?? throw AppException.Unauthenticated();
        var access = await _access.ResolveAsync(user.Id, ct);
        return ToProfile(user, access);
    }

    private async Task<TokenResponse> IssueAsync(User user, CancellationToken ct, RefreshToken? replacedFrom = null)
    {
        var access = await _access.ResolveAsync(user.Id, ct);
        var profile = ToProfile(user, access);
        var accessToken = _tokens.CreateAccessToken(user, access.Roles, access.Permissions, access.DataScope.ToString());

        var raw = _tokens.CreateRefreshToken();
        var refresh = new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            TokenHash = _tokens.HashRefreshToken(raw),
            CreatedAt = _clock.UtcNow,
            ExpiresAt = _clock.UtcNow.AddDays(_options.RefreshTokenDays),
            IpAddress = _current.IpAddress,
            DeviceInfo = _current.UserAgent,
        };
        _db.RefreshTokens.Add(refresh);
        if (replacedFrom is not null) replacedFrom.ReplacedByTokenId = refresh.Id;

        return new TokenResponse(accessToken.Token, raw, accessToken.ExpiresAt, profile);
    }

    private static UserProfileDto ToProfile(User user, UserAccess access) => new(
        user.Id,
        user.Username,
        user.DisplayName,
        user.Email,
        user.MustChangePassword,
        access.DataScope.ToString(),
        access.Roles,
        access.Permissions);
}
