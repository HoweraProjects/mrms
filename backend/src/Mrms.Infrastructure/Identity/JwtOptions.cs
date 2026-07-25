namespace Mrms.Infrastructure.Identity;

/// <summary>JWT signing/validation parameters, bound from configuration (section "Jwt").</summary>
public class JwtOptions
{
    public string Issuer { get; set; } = "mrms";
    public string Audience { get; set; } = "mrms-client";
    public string SigningKey { get; set; } = string.Empty;
}
