namespace Mrms.Domain.Enums;

// Workflow enumerations from the SRS. Sprint 1 seeds/persists the foundation modules;
// these are defined now so the domain vocabulary is complete and stable for later sprints.

/// <summary>Device primary repair status (SRS §10.1).</summary>
public enum DeviceRepairStatus
{
    Received = 0,       // RECEIVED 已收件
    Repairing = 1,      // REPAIRING 維修中
    Outsourced = 2,     // OUTSOURCED 委外中
    WaitingCustomer = 3,// WAITING_CUSTOMER 待客戶確認
    Completed = 4,      // COMPLETED 已完成
    Delivered = 5,      // DELIVERED 已交件
    Cancelled = 6,      // CANCELLED 已取消

    // Assumption (AI-004): devices exist on a draft case before technical receipt; §10.1 starts at
    // RECEIVED which AR-001 assigns at 點收. This pre-state only transitions to RECEIVED on receive.
    PendingReceipt = 7, // PENDING_RECEIPT 待點收
}

/// <summary>Repair method (SRS §6.2 repair_method).</summary>
public enum RepairMethod
{
    Internal = 0,   // INTERNAL
    Outsourced = 1, // OUTSOURCED
}

/// <summary>Quotation version lifecycle (SRS §12.2).</summary>
public enum QuotationStatus
{
    Draft = 0,
    Issued = 1,
    WaitingCustomer = 2,
    Accepted = 3,
    Rejected = 4,
    Expired = 5,
    Superseded = 6,
}

/// <summary>Quotation version type (SRS §6.4 quotation_type).</summary>
public enum QuotationType
{
    Original = 0,
    Additional = 1,
    Adjustment = 2,
}

/// <summary>Outsourcing order status (SRS §13.2).</summary>
public enum OutsourcingStatus
{
    Draft = 0,
    Sent = 1,
    VendorRepairing = 2,
    WaitingReturn = 3,
    Returned = 4,
    Completed = 5,
    Cancelled = 6,
}

/// <summary>Spare device lifecycle status (SRS §14.1).</summary>
public enum SpareDeviceStatus
{
    Available = 0,
    Loaned = 1,
    Repairing = 2,
    Outsourced = 3,
    Transferred = 4,
    Scrapped = 5,
}

/// <summary>Case-level rollup status (SRS §20 case_status / AR-010).</summary>
public enum CaseStatus
{
    Draft = 0,
    Submitted = 1,
    Received = 2,
    InProgress = 3,
    PartiallyCompleted = 4,
    Completed = 5,
    Delivered = 6,
    Cancelled = 7,
}

/// <summary>Contract lifecycle.</summary>
public enum ContractStatus
{
    Draft = 0,
    Active = 1,
    Expired = 2,
    Terminated = 3,
}

/// <summary>Spare-device stock movement types (SRS §14.2).</summary>
public enum SpareMovementType
{
    Inbound = 0,     // 入庫
    Loan = 1,        // 借出
    Return = 2,      // 歸還
    Repair = 3,      // 維修
    Outsource = 4,   // 委外
    Transfer = 5,    // 永久移轉
    Scrap = 6,       // 報廢
    Adjust = 7,      // 盤點調整
}

/// <summary>Notification delivery channel (SRS §17.1).</summary>
public enum NotificationChannel
{
    InApp = 0,
    Email = 1,
    Line = 2,
}

/// <summary>Notification delivery state.</summary>
public enum NotificationStatus
{
    Pending = 0,
    Sent = 1,
    Failed = 2,
}
