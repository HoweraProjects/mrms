namespace Mrms.Application.Security;

/// <summary>Auth/session tuning (SRS §2.4 / §22.2). Bound from configuration at startup.</summary>
public class SecurityOptions
{
    public int AccessTokenMinutes { get; set; } = 30;
    public int RefreshTokenDays { get; set; } = 7;
    public int MaxFailedLogins { get; set; } = 5;
    public int LockoutMinutes { get; set; } = 15;
}
