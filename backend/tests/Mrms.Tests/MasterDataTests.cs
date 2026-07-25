using FluentAssertions;
using Mrms.Application.Common;
using Mrms.Application.MasterData.Customers;
using Mrms.Tests.Support;
using Xunit;

namespace Mrms.Tests;

public class MasterDataTests
{
    [Fact]
    public async Task Create_then_list_customer()
    {
        using var h = new TestHarness();
        var svc = new CustomerService(h.Db);

        var id = await svc.CreateAsync(new CreateCustomerRequest("C900", "測試客戶", null, null, null, null, null));
        var page = await svc.ListAsync(new PageRequest { Page = 1, PageSize = 10 });

        page.Total.Should().Be(1);
        page.Items.Single().Id.Should().Be(id);
        page.Items.Single().Code.Should().Be("C900");
    }

    [Fact]
    public async Task Duplicate_code_is_rejected()
    {
        using var h = new TestHarness();
        var svc = new CustomerService(h.Db);
        await svc.CreateAsync(new CreateCustomerRequest("C901", "A", null, null, null, null, null));

        var ex = await Assert.ThrowsAsync<AppException>(() =>
            svc.CreateAsync(new CreateCustomerRequest("C901", "B", null, null, null, null, null)));
        ex.Code.Should().Be(ErrorCodes.Duplicate);
    }

    [Fact]
    public async Task Stale_version_triggers_concurrency_conflict()
    {
        using var h = new TestHarness();
        var svc = new CustomerService(h.Db);
        var id = await svc.CreateAsync(new CreateCustomerRequest("C902", "A", null, null, null, null, null));

        var current = await svc.GetAsync(id);
        // Update once with the correct version.
        await svc.UpdateAsync(id, new UpdateCustomerRequest("A2", null, null, null, null, true, null, current.Version));

        // Re-using the now-stale version must fail.
        var ex = await Assert.ThrowsAsync<AppException>(() =>
            svc.UpdateAsync(id, new UpdateCustomerRequest("A3", null, null, null, null, true, null, current.Version)));
        ex.Code.Should().Be(ErrorCodes.ConcurrencyConflict);
    }

    [Fact]
    public async Task Soft_delete_hides_customer_and_writes_audit()
    {
        using var h = new TestHarness();
        var svc = new CustomerService(h.Db);
        var id = await svc.CreateAsync(new CreateCustomerRequest("C903", "A", null, null, null, null, null));

        await svc.DeleteAsync(id);
        var page = await svc.ListAsync(new PageRequest { Page = 1, PageSize = 10 });
        page.Items.Should().NotContain(c => c.Id == id);

        // The interceptor recorded CREATE + DELETE audit rows for an authenticated principal.
        h.Db.AuditLogs.Count(a => a.EntityType == "Customer").Should().BeGreaterThanOrEqualTo(2);
    }
}
