using FluentAssertions;
using Mrms.Application.Common;
using Mrms.Application.InventorySpare;
using Mrms.Application.Notifications;
using Mrms.Application.Outsourcing;
using Mrms.Application.Quotations;
using Mrms.Application.Repair;
using Mrms.Application.Security;
using Mrms.Domain.Enums;
using Mrms.Domain.Identity;
using Mrms.Domain.MasterData;
using Mrms.Tests.Support;
using Xunit;

namespace Mrms.Tests;

/// <summary>End-to-end service tests for the SRS acceptance criteria (§23).</summary>
public class RepairFlowTests : IDisposable
{
    private readonly TestHarness _h;
    private readonly ScopeService _scope;
    private readonly NotificationService _notifications;
    private readonly ActivityWriter _activity;
    private readonly RepairCaseService _cases;
    private readonly RepairDeviceService _devices;
    private readonly QuotationService _quotations;
    private readonly OutsourcingService _outsourcing;
    private readonly SpareService _spares;

    private readonly Guid _customerId;
    private readonly Guid _employeeId;

    public RepairFlowTests()
    {
        _h = new TestHarness();
        var seq = new FakeSequence();
        var sysParams = new FakeParams();
        _scope = new ScopeService(_h.Db, _h.CurrentUser);
        _notifications = new NotificationService(_h.Db, _h.Clock, _h.CurrentUser);
        _activity = new ActivityWriter(_h.Db, _h.Clock, _h.CurrentUser);
        _cases = new RepairCaseService(_h.Db, _h.CurrentUser, _h.Clock, seq, _scope, _notifications, _activity);
        _devices = new RepairDeviceService(_h.Db, _h.CurrentUser, _h.Clock, _scope, _cases, _notifications, _activity);
        _quotations = new QuotationService(_h.Db, _h.CurrentUser, _h.Clock, seq, sysParams, _cases, _devices, _notifications, _activity);
        _outsourcing = new OutsourcingService(_h.Db, _h.CurrentUser, _h.Clock, seq, _cases, _devices, _notifications, _activity);
        _spares = new SpareService(_h.Db, _h.CurrentUser, _h.Clock, sysParams, _cases, _devices, _notifications, _activity);

        // Base data: customer + employee (linked to the current test user).
        var customer = new Customer { Code = "C1", Name = "客戶一" };
        var employee = new Employee { Code = "E1", Name = "小明" };
        _h.Db.Customers.Add(customer);
        _h.Db.Employees.Add(employee);
        _h.Db.Users.Add(new User
        {
            Id = _h.CurrentUser.UserId!.Value, Username = "tester", DisplayName = "tester",
            PasswordHash = "x", EmployeeId = employee.Id, IsActive = true,
        });
        _h.Db.SaveChanges();
        _customerId = customer.Id;
        _employeeId = employee.Id;
    }

    public void Dispose() => _h.Dispose();

    private async Task<Guid> NewCaseAsync(int deviceCount = 0)
        => await _cases.CreateAsync(new CreateCaseRequest(_customerId, "PJ-1", null, false, _employeeId, null, null, deviceCount));

    // AC-001: asking for 3 devices creates exactly 3 rows — never a fixed five.
    [Fact]
    public async Task AC001_dynamic_device_rows()
    {
        var caseId = await NewCaseAsync(3);
        var detail = await _cases.GetAsync(caseId);
        detail.Devices.Should().HaveCount(3);
    }

    // AC-002: abc001 and ABC001 are the same serial.
    [Fact]
    public async Task AC002_serial_normalization()
    {
        var caseId = await NewCaseAsync();
        await _devices.ScanAsync(new ScanRequest(caseId, " abc001\n"));
        var act = () => _devices.ScanAsync(new ScanRequest(caseId, "ABC001"));
        (await Assert.ThrowsAsync<AppException>(act)).Code.Should().Be("DUPLICATE_SERIAL_IN_CASE");
    }

    // AC-003: batch update touches only checked fields on the selected rows; serial can never batch-apply.
    [Fact]
    public async Task AC003_batch_update_applies_only_checked_fields()
    {
        var caseId = await NewCaseAsync(3);
        var detail = await _cases.GetAsync(caseId);
        var ids = detail.Devices.Select(d => d.Id).Take(2).ToList();

        var results = await _devices.BatchUpdateAsync(new BatchUpdateRequest(
            ids, new[] { "failureCause" }, null, null, null, null, null,
            "電容故障", "更換零件", "OK", "PASS", "note"));
        results.Should().OnlyContain(r => r.Success);

        var after = await _cases.GetAsync(caseId);
        after.Devices.Count(d => d.FailureCause == "電容故障").Should().Be(2);
        // Unchecked fields must remain untouched.
        after.Devices.Should().OnlyContain(d => d.RepairResult == null);

        var act = () => _devices.BatchUpdateAsync(new BatchUpdateRequest(
            ids, new[] { "serialNumber" }, null, null, null, null, null, null, null, null, null, null));
        await Assert.ThrowsAsync<AppException>(act); // FR-DEV-005
    }

    // AC-005 (+DR-005): overdue is a flag; the primary status stays.
    [Fact]
    public async Task AC005_overdue_is_flag_not_status()
    {
        var caseId = await NewCaseAsync(1);
        await _cases.SubmitAsync(caseId);
        _h.CurrentUser.Roles = new[] { RoleCodes.TechReceiver };
        await _cases.TechnicalReceiveAsync(caseId);
        _h.CurrentUser.Roles = new[] { RoleCodes.SysAdmin };

        var device = (await _cases.GetAsync(caseId)).Devices.Single();
        await _devices.UpdateAsync(device.Id, new UpdateDeviceRequest(null, null, null,
            DateOnly.FromDateTime(_h.Clock.UtcNow.UtcDateTime).AddDays(-3), null, null, null, null, null, null,
            null, null, null, null, device.Version));

        var after = (await _cases.GetAsync(caseId)).Devices.Single();
        after.IsOverdue.Should().BeTrue();
        after.RepairStatus.Should().Be(nameof(DeviceRepairStatus.Received));
    }

    // AC-006 + AR-003: outsourcing send → OUTSOURCED; receive → back to REPAIRING.
    [Fact]
    public async Task AC006_outsourcing_flow()
    {
        var caseId = await NewCaseAsync(1);
        await _cases.SubmitAsync(caseId);
        await _cases.TechnicalReceiveAsync(caseId);
        var device = (await _cases.GetAsync(caseId)).Devices.Single();

        var vendorId = await _outsourcing.CreateVendorAsync(new UpsertVendorRequest("V1", "廠商一", null, null, null, null, null, true, null, null));
        var orderId = await _outsourcing.CreateOrderAsync(new CreateOrderRequest(device.Id, vendorId, null, null, null, null, null, null, null, null));
        await _outsourcing.SendAsync(orderId);

        (await _devices.GetAsync(device.Id)).RepairStatus.Should().Be(nameof(DeviceRepairStatus.Outsourced));

        await _outsourcing.ReceiveAsync(orderId, new ReceiveOrderRequest(null, 1500m, "更換主板", AcceptAsCompleted: false));
        (await _devices.GetAsync(device.Id)).RepairStatus.Should().Be(nameof(DeviceRepairStatus.Repairing));
    }

    // AC-007 + AC-008: accepted quotations are immutable (new version required); amounts keep net/tax/gross.
    [Fact]
    public async Task AC007_AC008_quotation_lock_and_amounts()
    {
        var caseId = await NewCaseAsync(1);
        await _cases.SubmitAsync(caseId);
        await _cases.TechnicalReceiveAsync(caseId);
        var device = (await _cases.GetAsync(caseId)).Devices.Single();

        var quoteId = await _quotations.CreateAsync(new CreateQuotationRequest(caseId, null,
            new[] { new ItemInput(device.Id, "維修費", 1, 1000m) }));
        await _quotations.IssueAsync(quoteId, new IssueRequest(NeedsCustomerConfirmation: true));

        (await _devices.GetAsync(device.Id)).RepairStatus.Should().Be(nameof(DeviceRepairStatus.WaitingCustomer));

        await _quotations.AcceptAsync(quoteId, new AcceptRequest("陳協理"));
        var accepted = await _quotations.GetAsync(quoteId);
        accepted.Status.Should().Be(nameof(QuotationStatus.Accepted));
        accepted.CurrentVersion.NetAmount.Should().Be(1000m);
        accepted.CurrentVersion.TaxAmount.Should().Be(50m);     // 5% tax param
        accepted.CurrentVersion.GrossAmount.Should().Be(1050m); // customer-facing gross (AC-008)

        // Editing the accepted version is forbidden.
        var act = () => _quotations.UpdateDraftAsync(quoteId,
            new UpdateDraftRequest(null, new[] { new ItemInput(null, "hack", 1, 1m) }, accepted.Version));
        await Assert.ThrowsAsync<AppException>(act);

        // Adjustment: new version supersedes the accepted one.
        var newVersion = await _quotations.NewVersionAsync(quoteId,
            new NewVersionRequest("ADJUSTMENT", "折讓", new[] { new ItemInput(device.Id, "維修費(折讓)", 1, 900m) }));
        newVersion.Should().Be(2);
        var revised = await _quotations.GetAsync(quoteId);
        revised.Versions.Single(v => v.VersionNo == 1).Status.Should().Be(nameof(QuotationStatus.Superseded));
        revised.CurrentVersion.Status.Should().Be(nameof(QuotationStatus.Draft));

        // Devices resumed repairing after acceptance; case totals were refreshed on accept.
        (await _devices.GetAsync(device.Id)).RepairStatus.Should().Be(nameof(DeviceRepairStatus.Repairing));
    }

    // AC-009: replacement transfers the spare to the customer; original becomes follow-up repair stock.
    [Fact]
    public async Task AC009_direct_replacement()
    {
        var caseId = await NewCaseAsync();
        await _devices.ScanAsync(new ScanRequest(caseId, "ORIG-01"));
        await _cases.SubmitAsync(caseId);
        await _cases.TechnicalReceiveAsync(caseId);
        var device = (await _cases.GetAsync(caseId)).Devices.Single();

        await _spares.CreateAsync(new UpsertSpareRequest(null, "SPARE-01", null, "PURCHASED", null, null));
        await _spares.ReplaceAsync(device.Id, new ReplaceRequest("SPARE-01", "無法及時修復"));

        var after = await _devices.GetAsync(device.Id);
        after.RepairStatus.Should().Be(nameof(DeviceRepairStatus.Delivered));
        after.DirectReplacement.Should().BeTrue();

        var spares = await _spares.ListAsync(new SpareFilter { PageSize = 50 });
        spares.Items.Single(s => s.SerialNumber == "SPARE-01").Status.Should().Be(nameof(SpareDeviceStatus.Transferred));
        // Original unit entered company stock pending follow-up repair (§14.3) — not marked repaired (§26.6).
        spares.Items.Single(s => s.SerialNumber == "ORIG-01").Status.Should().Be(nameof(SpareDeviceStatus.Repairing));
    }

    // AC-010: a loaned spare cannot be loaned again; it returns to AVAILABLE only after a checked return.
    [Fact]
    public async Task AC010_spare_loan_cycle()
    {
        var caseId = await NewCaseAsync(2);
        await _cases.SubmitAsync(caseId);
        await _cases.TechnicalReceiveAsync(caseId);
        var devices = (await _cases.GetAsync(caseId)).Devices;

        await _spares.CreateAsync(new UpsertSpareRequest(null, "LN-01", null, "PURCHASED", null, null));
        var loanId = await _spares.LoanAsync(devices[0].Id, new LoanSpareRequest("LN-01", null, null));

        var again = () => _spares.LoanAsync(devices[1].Id, new LoanSpareRequest("LN-01", null, null));
        await Assert.ThrowsAsync<AppException>(again);

        // Unchecked return → not available yet.
        await _spares.ReturnLoanAsync(loanId, new ReturnLoanRequest(Checked: false, null));
        (await _spares.ListAsync(new SpareFilter { PageSize = 10 })).Items
            .Single(s => s.SerialNumber == "LN-01").Status.Should().Be(nameof(SpareDeviceStatus.Repairing));
    }

    // AR-010: case status rolls up from device statuses.
    [Fact]
    public async Task AR010_case_rollup()
    {
        var caseId = await NewCaseAsync(2);
        await _cases.SubmitAsync(caseId);
        await _cases.TechnicalReceiveAsync(caseId);
        var devices = (await _cases.GetAsync(caseId)).Devices;

        await _devices.StartRepairAsync(devices[0].Id);
        (await _cases.GetAsync(caseId)).CaseStatus.Should().Be(nameof(CaseStatus.InProgress));

        var today = DateOnly.FromDateTime(_h.Clock.UtcNow.UtcDateTime);
        await _devices.CompleteAsync(devices[0].Id, new CompleteDeviceRequest(today, _employeeId, "老化", "更換", "修復", "PASS", 2m));
        (await _cases.GetAsync(caseId)).CaseStatus.Should().Be(nameof(CaseStatus.PartiallyCompleted));

        await _devices.StartRepairAsync(devices[1].Id);
        await _devices.CompleteAsync(devices[1].Id, new CompleteDeviceRequest(today, _employeeId, "老化", "更換", "修復", "PASS", 1m));
        (await _cases.GetAsync(caseId)).CaseStatus.Should().Be(nameof(CaseStatus.Completed));

        await _cases.DeliverAsync(caseId, new DeliverRequest(null, "王先生", "宅配", null));
        (await _cases.GetAsync(caseId)).CaseStatus.Should().Be(nameof(CaseStatus.Delivered));
    }

    // §26.4: OUTSOURCED / WAITING_CUSTOMER cannot be hand-picked in batch updates.
    [Fact]
    public async Task Event_driven_statuses_cannot_be_batch_selected()
    {
        var caseId = await NewCaseAsync(1);
        await _cases.SubmitAsync(caseId);
        await _cases.TechnicalReceiveAsync(caseId);
        var device = (await _cases.GetAsync(caseId)).Devices.Single();

        var results = await _devices.BatchUpdateAsync(new BatchUpdateRequest(
            new[] { device.Id }, new[] { "repairStatus" }, null, null, null,
            "Outsourced", null, null, null, null, null, null));
        results.Single().Success.Should().BeFalse();
        results.Single().Error.Should().Contain("委外");
    }

    // §11: completion requires the mandatory fields.
    [Fact]
    public async Task Completion_requires_mandatory_fields()
    {
        var caseId = await NewCaseAsync(1);
        await _cases.SubmitAsync(caseId);
        await _cases.TechnicalReceiveAsync(caseId);
        var device = (await _cases.GetAsync(caseId)).Devices.Single();
        await _devices.StartRepairAsync(device.Id);

        var act = () => _devices.CompleteAsync(device.Id, new CompleteDeviceRequest(
            DateOnly.FromDateTime(_h.Clock.UtcNow.UtcDateTime), _employeeId, "", "", "", "", null));
        (await Assert.ThrowsAsync<AppException>(act)).Message.Should().Contain("完修必填");
    }

    private sealed class FakeSequence : Application.Abstractions.ISequenceService
    {
        private readonly Dictionary<string, long> _counters = new();
        public Task<long> NextAsync(string key, CancellationToken ct = default)
        {
            _counters[key] = _counters.GetValueOrDefault(key) + 1;
            return Task.FromResult(_counters[key]);
        }
    }

    private sealed class FakeParams : Application.Abstractions.ISystemParams
    {
        public Task<decimal> GetDecimalAsync(string key, decimal fallback, CancellationToken ct = default)
            => Task.FromResult(fallback);
        public Task<int> GetIntAsync(string key, int fallback, CancellationToken ct = default)
            => Task.FromResult(fallback);
    }
}
