using Mrms.Domain.Common;

namespace Mrms.Domain.MasterData;

/// <summary>Product master record (device model catalogue). A repaired device references a product.</summary>
public class Product : AuditableEntity
{
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Model { get; set; }
    public string? Brand { get; set; }
    public string? Category { get; set; }
    public string? Specification { get; set; }
    public bool IsActive { get; set; } = true;
    public string? Note { get; set; }
}
