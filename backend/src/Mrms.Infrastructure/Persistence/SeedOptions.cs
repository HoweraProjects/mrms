namespace Mrms.Infrastructure.Persistence;

/// <summary>Bootstrap admin + demo-seed configuration (section "Seed").</summary>
public class SeedOptions
{
    public string AdminUsername { get; set; } = "admin";
    public string AdminDisplayName { get; set; } = "系統管理員";
    public string? AdminEmail { get; set; }

    /// <summary>Required on a blank database — seeding fails fast if empty (no hard-coded default password).</summary>
    public string AdminPassword { get; set; } = string.Empty;

    /// <summary>Seed a couple of demo customers/products on first run (non-production convenience).</summary>
    public bool SeedDemoData { get; set; } = true;
}
