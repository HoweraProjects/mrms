using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Mrms.Infrastructure.Persistence;

/// <summary>Enables <c>dotnet ef migrations</c> without running the API host. Connection string need not be live.</summary>
public class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<MrmsDbContext>
{
    public MrmsDbContext CreateDbContext(string[] args)
    {
        var conn = Environment.GetEnvironmentVariable("ConnectionStrings__Default")
                   ?? "Host=localhost;Port=5432;Database=mrms;Username=mrms;Password=mrms";
        var options = new DbContextOptionsBuilder<MrmsDbContext>()
            .UseNpgsql(conn)
            .Options;
        return new MrmsDbContext(options);
    }
}
