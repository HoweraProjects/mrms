namespace Mrms.Application.Security;

/// <summary>Custom JWT claim types used across token issuance and request authorization.</summary>
public static class MrmsClaims
{
    public const string Role = "role";
    public const string Permission = "perm";
    public const string DepartmentId = "dept";
    public const string DataScope = "scope_data";
}
