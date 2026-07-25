using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Mrms.Application.Abstractions;
using Mrms.Infrastructure.Persistence;

namespace Mrms.Infrastructure.Platform;

/// <summary>
/// Transaction-safe named counters. Postgres: atomic upsert with RETURNING; non-relational
/// providers (unit tests) fall back to an in-process counter.
/// </summary>
public class SequenceService : ISequenceService
{
    private static readonly ConcurrentDictionary<string, long> InMemoryCounters = new();
    private readonly MrmsDbContext _db;

    public SequenceService(MrmsDbContext db) => _db = db;

    public async Task<long> NextAsync(string key, CancellationToken ct = default)
    {
        if (!_db.Database.IsRelational())
            return InMemoryCounters.AddOrUpdate(key, 1, (_, v) => v + 1);

        var result = await _db.Database.SqlQuery<long>($@"
            INSERT INTO number_sequences (key, value) VALUES ({key}, 1)
            ON CONFLICT (key) DO UPDATE SET value = number_sequences.value + 1
            RETURNING value AS ""Value""").ToListAsync(ct);
        return result[0];
    }
}

/// <summary>Local-disk file storage (Phase 1 of §2.5; swap for Blob/S3 later behind the same interface).</summary>
public class LocalFileStorage : IFileStorage
{
    private readonly string _root;

    public LocalFileStorage(string root)
    {
        _root = root;
        Directory.CreateDirectory(_root);
    }

    public async Task<string> SaveAsync(string suggestedPath, Stream content, CancellationToken ct = default)
    {
        var relative = suggestedPath.Replace('\\', '/').TrimStart('/');
        if (relative.Contains("..")) throw new InvalidOperationException("invalid storage path");
        var full = Path.Combine(_root, relative);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        await using var file = File.Create(full);
        await content.CopyToAsync(file, ct);
        return relative;
    }

    public Task<Stream> OpenReadAsync(string storagePath, CancellationToken ct = default)
    {
        var full = Path.Combine(_root, storagePath.Replace('\\', '/').TrimStart('/'));
        if (!File.Exists(full)) throw new FileNotFoundException("attachment content missing", storagePath);
        return Task.FromResult<Stream>(File.OpenRead(full));
    }

    public Task DeleteAsync(string storagePath, CancellationToken ct = default)
    {
        var full = Path.Combine(_root, storagePath.Replace('\\', '/').TrimStart('/'));
        if (File.Exists(full)) File.Delete(full);
        return Task.CompletedTask;
    }
}

/// <summary>Reads SystemParams with in-request simplicity (values are tiny; no caching needed yet).</summary>
public class SystemParamsService : ISystemParams
{
    private readonly IAppDbContext _db;
    public SystemParamsService(IAppDbContext db) => _db = db;

    public async Task<decimal> GetDecimalAsync(string key, decimal fallback, CancellationToken ct = default)
    {
        var raw = await _db.SystemParams.AsNoTracking().Where(p => p.Key == key)
            .Select(p => p.Value).FirstOrDefaultAsync(ct);
        return decimal.TryParse(raw, out var value) ? value : fallback;
    }

    public async Task<int> GetIntAsync(string key, int fallback, CancellationToken ct = default)
    {
        var raw = await _db.SystemParams.AsNoTracking().Where(p => p.Key == key)
            .Select(p => p.Value).FirstOrDefaultAsync(ct);
        return int.TryParse(raw, out var value) ? value : fallback;
    }
}
