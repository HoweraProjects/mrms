using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.Security;
using Mrms.Domain.Enums;

namespace Mrms.Application.Repair;

/// <summary>
/// Device state machine (SRS §10.3) — event-driven (DR-007): OUTSOURCED / WAITING_CUSTOMER are entered
/// only via outsourcing-send / quotation-issue events, never picked manually (§26.4).
/// Role lists come from the §10.3 table; SYS_ADMIN always passes.
/// </summary>
public static class DeviceWorkflow
{
    public sealed record Transition(
        DeviceRepairStatus From,
        DeviceRepairStatus To,
        string Event,
        string[] Roles);

    private static string[] R(params string[] roles) => roles;

    /// <summary>Registered transitions. "Event" keys are referenced by the command services.</summary>
    public static readonly IReadOnlyList<Transition> Transitions = new[]
    {
        new Transition(DeviceRepairStatus.PendingReceipt, DeviceRepairStatus.Received, Events.TechnicalReceive,
            R(RoleCodes.TechReceiver, RoleCodes.TechManager)),
        new Transition(DeviceRepairStatus.Received, DeviceRepairStatus.Repairing, Events.StartRepair,
            R(RoleCodes.Technician, RoleCodes.TechManager)),
        new Transition(DeviceRepairStatus.Received, DeviceRepairStatus.Outsourced, Events.OutsourcingSent,
            R(RoleCodes.TechManager, RoleCodes.Warehouse)),
        new Transition(DeviceRepairStatus.Received, DeviceRepairStatus.WaitingCustomer, Events.QuotationIssued,
            R(RoleCodes.Quotation)),
        new Transition(DeviceRepairStatus.Repairing, DeviceRepairStatus.Outsourced, Events.OutsourcingSent,
            R(RoleCodes.TechManager)),
        new Transition(DeviceRepairStatus.Repairing, DeviceRepairStatus.WaitingCustomer, Events.QuotationIssued,
            R(RoleCodes.Quotation)),
        new Transition(DeviceRepairStatus.Outsourced, DeviceRepairStatus.Repairing, Events.OutsourcingReturned,
            R(RoleCodes.Technician, RoleCodes.TechManager)),
        new Transition(DeviceRepairStatus.WaitingCustomer, DeviceRepairStatus.Repairing, Events.QuotationAccepted,
            R(RoleCodes.Quotation, RoleCodes.TechManager)),
        new Transition(DeviceRepairStatus.WaitingCustomer, DeviceRepairStatus.Cancelled, Events.QuotationRejected,
            R(RoleCodes.Quotation, RoleCodes.TechManager)),
        new Transition(DeviceRepairStatus.Repairing, DeviceRepairStatus.Completed, Events.Complete,
            R(RoleCodes.Technician, RoleCodes.TechManager)),
        new Transition(DeviceRepairStatus.Outsourced, DeviceRepairStatus.Completed, Events.OutsourcingAcceptedComplete,
            R(RoleCodes.TechManager)),
        new Transition(DeviceRepairStatus.Completed, DeviceRepairStatus.Delivered, Events.Deliver,
            R(RoleCodes.Warehouse, RoleCodes.Service)),
        new Transition(DeviceRepairStatus.Received, DeviceRepairStatus.Delivered, Events.DirectReplacement,
            R(RoleCodes.Warehouse, RoleCodes.TechManager)),
    };

    /// <summary>Cancellation from any non-terminal state (§10.3 last row — 授權角色, reason required).</summary>
    public static readonly string[] CancelRoles = R(RoleCodes.Service, RoleCodes.TechManager, RoleCodes.Manager);

    public static class Events
    {
        public const string TechnicalReceive = "TECHNICAL_RECEIVE";
        public const string StartRepair = "START_REPAIR";
        public const string OutsourcingSent = "OUTSOURCING_SENT";
        public const string OutsourcingReturned = "OUTSOURCING_RETURNED";
        public const string OutsourcingAcceptedComplete = "OUTSOURCING_ACCEPTED_COMPLETE";
        public const string QuotationIssued = "QUOTATION_ISSUED";
        public const string QuotationAccepted = "QUOTATION_ACCEPTED";
        public const string QuotationRejected = "QUOTATION_REJECTED";
        public const string Complete = "COMPLETE";
        public const string Deliver = "DELIVER";
        public const string DirectReplacement = "DIRECT_REPLACEMENT";
        public const string Cancel = "CANCEL";
    }

    public static bool IsTerminal(DeviceRepairStatus status) =>
        status is DeviceRepairStatus.Delivered or DeviceRepairStatus.Cancelled;

    /// <summary>Finds the transition for (from, event) or throws 409 STATE_TRANSITION_INVALID.</summary>
    public static Transition Require(DeviceRepairStatus from, string @event)
    {
        var t = Transitions.FirstOrDefault(x => x.From == from && x.Event == @event);
        if (t is null)
            throw new AppException(409, "STATE_TRANSITION_INVALID", $"狀態 {from} 不允許事件 {@event}");
        return t;
    }

    /// <summary>Asserts the caller holds one of the transition's roles (SYS_ADMIN always allowed).</summary>
    public static void RequireRole(ICurrentUser user, IEnumerable<string> allowedRoles)
    {
        if (user.Roles.Contains(RoleCodes.SysAdmin)) return;
        if (!user.Roles.Intersect(allowedRoles).Any())
            throw AppException.Forbidden("目前角色不允許執行此狀態轉換");
    }
}
