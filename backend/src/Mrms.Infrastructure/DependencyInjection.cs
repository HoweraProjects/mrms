using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Mrms.Application.Abstractions;
using Mrms.Application.Security;
using Mrms.Infrastructure.Common;
using Mrms.Infrastructure.Identity;
using Mrms.Infrastructure.Notifications;
using Mrms.Infrastructure.Persistence;
using Mrms.Infrastructure.Platform;

namespace Mrms.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration config)
    {
        var security = config.GetSection("Security").Get<SecurityOptions>() ?? new SecurityOptions();
        var jwt = config.GetSection("Jwt").Get<JwtOptions>() ?? new JwtOptions();
        var seed = config.GetSection("Seed").Get<SeedOptions>() ?? new SeedOptions();

        if (string.IsNullOrWhiteSpace(jwt.SigningKey) || jwt.SigningKey.Length < 32)
            throw new InvalidOperationException("Jwt:SigningKey 必須設定且長度至少 32 字元。");

        services.AddSingleton(security);
        services.AddSingleton(jwt);
        services.AddSingleton(seed);

        services.AddSingleton<IClock, SystemClock>();
        services.AddSingleton<IPasswordHasher, BcryptPasswordHasher>();
        services.AddSingleton<ITokenService, JwtTokenService>();

        services.AddScoped<AuditSaveChangesInterceptor>();

        var connectionString = config.GetConnectionString("Default")
            ?? config["ConnectionStrings:Default"]
            ?? throw new InvalidOperationException("缺少資料庫連線字串 ConnectionStrings:Default。");

        services.AddDbContext<MrmsDbContext>((sp, options) =>
        {
            options.UseNpgsql(connectionString);
            options.AddInterceptors(sp.GetRequiredService<AuditSaveChangesInterceptor>());
        });

        services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<MrmsDbContext>());
        services.AddScoped<DbSeeder>();

        // Platform services
        services.AddScoped<ISequenceService, SequenceService>();
        services.AddScoped<ISystemParams, SystemParamsService>();
        var storageRoot = config["Storage:Root"] ?? "/app/data/attachments";
        services.AddSingleton<IFileStorage>(new LocalFileStorage(storageRoot));

        // Notification channels (provider pattern, §17.1) + background jobs
        var email = config.GetSection("Notifications:Email").Get<EmailOptions>() ?? new EmailOptions();
        var line = config.GetSection("Notifications:Line").Get<LineOptions>() ?? new LineOptions();
        services.AddSingleton(email);
        services.AddSingleton(line);
        services.AddHttpClient();
        services.AddSingleton<INotificationChannelProvider, InAppChannelProvider>();
        services.AddSingleton<INotificationChannelProvider, EmailChannelProvider>();
        services.AddSingleton<INotificationChannelProvider, LineChannelProvider>();
        if (config.GetValue("BackgroundJobs:Enabled", true))
        {
            services.AddHostedService<NotificationDispatcher>();
            services.AddHostedService<OverdueScanner>();
        }

        return services;
    }
}
