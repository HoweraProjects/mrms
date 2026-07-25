using Mrms.Domain.Identity;

namespace Mrms.Application.Abstractions;

/// <summary>Password hashing abstraction.</summary>
public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string hash, string password);
}

/// <summary>Issued access-token payload.</summary>
public sealed record AccessToken(string Token, DateTimeOffset ExpiresAt);

/// <summary>JWT / refresh-token issuance and hashing.</summary>
public interface ITokenService
{
    AccessToken CreateAccessToken(User user, IEnumerable<string> roles, IEnumerable<string> permissions, string dataScope);

    /// <summary>Returns a fresh opaque refresh token (raw value returned to the client).</summary>
    string CreateRefreshToken();

    /// <summary>SHA-256 hash of a refresh token; only the hash is persisted.</summary>
    string HashRefreshToken(string rawToken);
}

/// <summary>Wall-clock abstraction (testability; always UTC internally).</summary>
public interface IClock
{
    DateTimeOffset UtcNow { get; }
}
