namespace Mrms.Domain.Common;

/// <summary>Base type for all persisted entities. Uses a client-generated GUID PK.</summary>
public abstract class Entity
{
    public Guid Id { get; set; } = Guid.NewGuid();
}

/// <summary>Marker for soft-deletable entities (DR / §26.11 — no hard delete of business data with history).</summary>
public interface ISoftDelete
{
    bool IsDeleted { get; set; }
    DateTimeOffset? DeletedAt { get; set; }
    Guid? DeletedBy { get; set; }
}

/// <summary>
/// Auditable + optimistically-locked + soft-deletable base entity.
/// <c>Version</c> is the optimistic-locking concurrency token (§2.3, spec entity field <c>version int</c>);
/// it is incremented by the persistence layer on every update.
/// </summary>
public abstract class AuditableEntity : Entity, ISoftDelete
{
    public DateTimeOffset CreatedAt { get; set; }
    public Guid? CreatedBy { get; set; }
    public DateTimeOffset? UpdatedAt { get; set; }
    public Guid? UpdatedBy { get; set; }

    /// <summary>Optimistic-locking version. Configured as a concurrency token.</summary>
    public int Version { get; set; }

    public bool IsDeleted { get; set; }
    public DateTimeOffset? DeletedAt { get; set; }
    public Guid? DeletedBy { get; set; }
}
