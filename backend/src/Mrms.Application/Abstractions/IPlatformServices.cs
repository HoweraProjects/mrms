namespace Mrms.Application.Abstractions;

/// <summary>Transaction-safe business-number allocator (repair_receipt_no / quotation_no / outsourcing_no, §7).</summary>
public interface ISequenceService
{
    /// <summary>Returns the next value (1-based) for a named counter key, atomically.</summary>
    Task<long> NextAsync(string key, CancellationToken ct = default);
}

/// <summary>File storage abstraction (§2.5 — NAS/object-storage behind an interface; Phase 1: local disk).</summary>
public interface IFileStorage
{
    /// <summary>Stores content and returns the storage path/key.</summary>
    Task<string> SaveAsync(string suggestedPath, Stream content, CancellationToken ct = default);
    Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct = default);
    Task DeleteAsync(string storagePath, CancellationToken ct = default);
}

/// <summary>Typed access to <c>SystemParam</c> values with defaults.</summary>
public interface ISystemParams
{
    Task<decimal> GetDecimalAsync(string key, decimal fallback, CancellationToken ct = default);
    Task<int> GetIntAsync(string key, int fallback, CancellationToken ct = default);
}
