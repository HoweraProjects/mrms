using FluentAssertions;
using Mrms.Application.Security;
using Mrms.Domain.Enums;
using Xunit;

namespace Mrms.Tests;

public class AccessPolicyTests
{
    [Fact]
    public void Catalogue_has_unique_codes()
    {
        var codes = AccessPolicy.AllPermissions.Select(p => p.Code).ToList();
        codes.Should().OnlyHaveUniqueItems();
        codes.Should().NotBeEmpty();
    }

    [Fact]
    public void There_are_nine_system_roles()
    {
        AccessPolicy.Roles.Select(r => r.Code).Should().BeEquivalentTo(RoleCodes.All);
        RoleCodes.All.Should().HaveCount(9);
    }

    [Fact]
    public void SysAdmin_holds_every_permission()
    {
        var all = AccessPolicy.AllPermissions.Select(p => p.Code).ToHashSet();
        AccessPolicy.RoleGrants[RoleCodes.SysAdmin].Should().BeEquivalentTo(all);
    }

    [Fact]
    public void Grant_map_covers_exactly_the_system_roles()
    {
        AccessPolicy.RoleGrants.Keys.Should().BeEquivalentTo(RoleCodes.All);
    }

    [Fact]
    public void Quotation_role_can_only_view_repair_cases_but_manage_quotations()
    {
        var grants = AccessPolicy.RoleGrants[RoleCodes.Quotation];
        grants.Should().Contain(AccessPolicy.Code(PermissionModule.RepairCase, PermissionAction.View));
        grants.Should().NotContain(AccessPolicy.Code(PermissionModule.RepairCase, PermissionAction.Create));
        grants.Should().Contain(AccessPolicy.Code(PermissionModule.Quotation, PermissionAction.Submit));
    }

    [Fact]
    public void Technician_default_scope_is_self()
    {
        AccessPolicy.Roles.Single(r => r.Code == RoleCodes.Technician).DataScope.Should().Be(DataScope.Self);
    }
}
