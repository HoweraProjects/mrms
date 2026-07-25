using Mrms.Domain.Common;

namespace Mrms.Domain.SystemConfig;

/// <summary>Runtime-tunable system parameter (tax rate §12.4, attachment size limit §16.4, notice windows, …).</summary>
public class SystemParam : AuditableEntity
{
    public string Key { get; set; } = string.Empty;
    public string Value { get; set; } = string.Empty;
    public string? Description { get; set; }
}

/// <summary>Named business-number counter row (backing table for the sequence allocator).</summary>
public class NumberSequence
{
    public string Key { get; set; } = string.Empty;
    public long Value { get; set; }
}

/// <summary>Well-known parameter keys with defaults.</summary>
public static class ParamKeys
{
    public const string TaxRate = "quotation.tax_rate";                       // default 0.05
    public const string AttachmentMaxMb = "attachment.max_mb";                // default 20
    public const string ContractExpiryNoticeDays = "contract.expiry_notice_days"; // default 30
    public const string SpareLoanDueDays = "spare.loan_due_days";             // default 30
    public const string DueSoonDays = "repair.due_soon_days";                 // default 3
}
