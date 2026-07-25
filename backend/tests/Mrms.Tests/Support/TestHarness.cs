using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Application.Security;
using Mrms.Domain.Enums;
using Mrms.Infrastructure.Identity;
using Mrms.Infrastructure.Persistence;

namespace Mrms.Tests.Support;

public sealed class FixedClock : IClock
{
    public DateTimeOffset UtcNow { get; set; } = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
}

public sealed class FakeCurrentUser : ICurrentUser
{
    public Guid? UserId { get; set; } = Guid.NewGuid();
    public string? Username { get; set; } = "tester";
    public Guid? DepartmentId { get; set; }
    public bool IsAuthenticated { get; set; } = true;
    public IReadOnlyCollection<string> Roles { get; set; } = new[] { RoleCodes.SysAdmin };
    public IReadOnlyCollection<string> Permissions { get; set; } = AccessPolicy.AllPermissions.Select(p => p.Code).ToArray();
    public DataScope DataScope { get; set; } = DataScope.All;
    public string? IpAddress { get; set; } = "127.0.0.1";
    public string? UserAgent { get; set; } = "xunit";
    public bool HasPermission(string code) => Permissions.Contains(code);
}

/// <summary>Builds an isolated in-memory DbContext wired with the audit interceptor + fakes.</summary>
public sealed class TestHarness : IDisposable
{
    public MrmsDbContext Db { get; }
    public FakeCurrentUser CurrentUser { get; } = new();
    public FixedClock Clock { get; } = new();
    public IPasswordHasher Hasher { get; } = new BcryptPasswordHasher();
    public ITokenService Tokens { get; }
    public SecurityOptions Security { get; } = new();

    public TestHarness()
    {
        var interceptor = new AuditSaveChangesInterceptor(CurrentUser, Clock);
        var options = new DbContextOptionsBuilder<MrmsDbContext>()
            .UseInMemoryDatabase($"mrms-tests-{Guid.NewGuid()}")
            .AddInterceptors(interceptor)
            .Options;
        Db = new MrmsDbContext(options);
        Tokens = new JwtTokenService(
            new JwtOptions { SigningKey = "test-signing-key-that-is-long-enough-32b" },
            Security, Clock);
    }

    public UserAccessService Access() => new(Db);

    public async Task SeedAsync()
    {
        // In-memory provider ignores migrations; seed against the model directly.
        var seeder = new DbSeeder(Db, Hasher, new SeedOptions { AdminPassword = "Admin@12345" });
        // Suppress audit noise during seed by acting as an unauthenticated principal.
        CurrentUser.IsAuthenticated = false;
        await seeder.SeedAsync();
        CurrentUser.IsAuthenticated = true;
    }

    public void Dispose() => Db.Dispose();
}
