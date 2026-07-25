using FluentAssertions;
using Mrms.Application.Common;
using Mrms.Application.Identity.Auth;
using Mrms.Application.Security;
using Mrms.Tests.Support;
using Xunit;

namespace Mrms.Tests;

public class AuthFlowTests
{
    private static AuthService BuildAuth(TestHarness h) =>
        new(h.Db, h.Hasher, h.Tokens, h.Access(), h.Clock, h.Security, h.CurrentUser);

    [Fact]
    public async Task Seed_creates_admin_with_full_permissions()
    {
        using var h = new TestHarness();
        await h.SeedAsync();

        var auth = BuildAuth(h);
        var result = await auth.LoginAsync(new LoginRequest("admin", "Admin@12345"));

        result.User.Username.Should().Be("admin");
        result.User.MustChangePassword.Should().BeTrue();
        result.User.Roles.Should().Contain(RoleCodes.SysAdmin);
        result.User.Permissions.Should().Contain(AccessPolicy.AllPermissions.First().Code);
        result.AccessToken.Should().NotBeNullOrWhiteSpace();
        result.RefreshToken.Should().NotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task Wrong_password_locks_after_max_failures()
    {
        using var h = new TestHarness();
        h.Security.MaxFailedLogins = 3;
        await h.SeedAsync();
        var auth = BuildAuth(h);

        for (var i = 0; i < 3; i++)
            await Assert.ThrowsAsync<AppException>(() => auth.LoginAsync(new LoginRequest("admin", "wrong")));

        // Account is now locked; even the correct password is rejected until lockout expires.
        var ex = await Assert.ThrowsAsync<AppException>(() => auth.LoginAsync(new LoginRequest("admin", "Admin@12345")));
        ex.Code.Should().Be(ErrorCodes.AccountLocked);
    }

    [Fact]
    public async Task Refresh_rotates_token_and_revokes_old()
    {
        using var h = new TestHarness();
        await h.SeedAsync();
        var auth = BuildAuth(h);

        var first = await auth.LoginAsync(new LoginRequest("admin", "Admin@12345"));
        var refreshed = await auth.RefreshAsync(new RefreshRequest(first.RefreshToken));
        refreshed.RefreshToken.Should().NotBe(first.RefreshToken);

        // Old refresh token can no longer be used.
        await Assert.ThrowsAsync<AppException>(() => auth.RefreshAsync(new RefreshRequest(first.RefreshToken)));
    }
}
