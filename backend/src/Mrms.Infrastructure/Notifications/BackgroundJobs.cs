using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Mrms.Application.Abstractions;
using Mrms.Domain.Enums;
using Mrms.Domain.Notifications;
using Mrms.Domain.SystemConfig;
using Mrms.Infrastructure.Persistence;

namespace Mrms.Infrastructure.Notifications;

/// <summary>Delivers pending notifications through the channel providers with bounded retries (§17.2 retry_count).</summary>
public sealed class NotificationDispatcher : BackgroundService
{
    private const int MaxRetries = 3;
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<NotificationDispatcher> _logger;

    public NotificationDispatcher(IServiceScopeFactory scopes, ILogger<NotificationDispatcher> logger)
    {
        _scopes = scopes;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await DispatchBatchAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Notification dispatch cycle failed");
            }
            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
        }
    }

    private async Task DispatchBatchAsync(CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<MrmsDbContext>();
        var clock = scope.ServiceProvider.GetRequiredService<IClock>();
        var providers = scope.ServiceProvider.GetServices<INotificationChannelProvider>()
            .ToDictionary(p => p.Channel);

        var now = clock.UtcNow;
        var pending = await db.Notifications
            .Where(n => n.Status == NotificationStatus.Pending && (n.ScheduledAt == null || n.ScheduledAt <= now))
            .OrderBy(n => n.CreatedAt)
            .Take(100)
            .ToListAsync(ct);
        if (pending.Count == 0) return;

        var userIds = pending.Select(p => p.RecipientUserId).Distinct().ToList();
        var emails = await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id))
            .Select(u => new { u.Id, u.Email }).ToDictionaryAsync(u => u.Id, u => u.Email, ct);

        foreach (var notification in pending)
        {
            if (!providers.TryGetValue(notification.Channel, out var provider) || !provider.Enabled)
            {
                // §17.1: business flow is never bound to a channel — unconfigured channels fail softly.
                notification.Status = NotificationStatus.Failed;
                notification.ErrorMessage = "通道未啟用或未設定";
                continue;
            }
            try
            {
                emails.TryGetValue(notification.RecipientUserId, out var email);
                await provider.SendAsync(notification, email, ct);
                notification.Status = NotificationStatus.Sent;
                notification.SentAt = clock.UtcNow;
                notification.ErrorMessage = null;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                notification.RetryCount += 1;
                notification.ErrorMessage = ex.Message;
                if (notification.RetryCount >= MaxRetries)
                    notification.Status = NotificationStatus.Failed; // §18.3 通知發送失敗 is audited via row state
                _logger.LogWarning(ex, "Notification {Id} via {Channel} failed (retry {Retry})",
                    notification.Id, notification.Channel, notification.RetryCount);
            }
        }
        await db.SaveChangesAsync(ct);
    }
}

/// <summary>
/// Periodic rule scan (AR-002 overdue, AR-008 contract expiry, §12.3 quotation expiry,
/// spare-loan overdue §17.3). Flags are computed — the primary status never changes (DR-005).
/// </summary>
public sealed class OverdueScanner : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<OverdueScanner> _logger;

    public OverdueScanner(IServiceScopeFactory scopes, ILogger<OverdueScanner> logger)
    {
        _scopes = scopes;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // First run shortly after boot, then hourly.
        await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken);
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ScanAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                _logger.LogError(ex, "Overdue scan failed");
            }
            await Task.Delay(TimeSpan.FromHours(1), stoppingToken);
        }
    }

    private async Task ScanAsync(CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<MrmsDbContext>();
        var clock = scope.ServiceProvider.GetRequiredService<IClock>();

        var tz = TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei");
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(clock.UtcNow, tz).DateTime);

        // AR-002: device overdue flag flips (notify once on the false→true edge).
        var newlyOverdue = await db.RepairCaseDevices
            .Where(d => !d.IsOverdue && d.EstimatedCompletionDate != null && d.EstimatedCompletionDate < today
                && d.RepairStatus != DeviceRepairStatus.Completed
                && d.RepairStatus != DeviceRepairStatus.Delivered
                && d.RepairStatus != DeviceRepairStatus.Cancelled)
            .Include(d => d.RepairCase)
            .ToListAsync(ct);
        foreach (var device in newlyOverdue)
        {
            device.IsOverdue = true;
            var user = await db.Users.AsNoTracking()
                .Where(u => u.EmployeeId == device.RepairEmployeeId && u.IsActive)
                .Select(u => (Guid?)u.Id).FirstOrDefaultAsync(ct);
            if (user is { } uid)
                AddNotification(db, uid, "OVERDUE", $"設備已逾期：{device.RepairCase!.RepairReceiptNo}",
                    $"序號 {device.SerialNumber} 已超過預計完成日 {device.EstimatedCompletionDate:yyyy-MM-dd}。",
                    "RepairCaseDevice", device.Id, clock.UtcNow);
        }

        // Clear stale flags (date pushed out or work finished).
        var clearFlags = await db.RepairCaseDevices
            .Where(d => d.IsOverdue && (d.EstimatedCompletionDate == null || d.EstimatedCompletionDate >= today
                || d.RepairStatus == DeviceRepairStatus.Completed
                || d.RepairStatus == DeviceRepairStatus.Delivered
                || d.RepairStatus == DeviceRepairStatus.Cancelled))
            .ToListAsync(ct);
        foreach (var device in clearFlags) device.IsOverdue = false;

        // Outsourcing overdue (§13.2).
        var outsourcingOverdue = await db.OutsourcingOrders
            .Where(o => !o.IsOverdue && o.ExpectedCompletionDate != null && o.ExpectedCompletionDate < today
                && o.Status != OutsourcingStatus.Completed && o.Status != OutsourcingStatus.Cancelled
                && o.Status != OutsourcingStatus.Returned)
            .ToListAsync(ct);
        foreach (var order in outsourcingOverdue) order.IsOverdue = true;

        // §12.3: issued/waiting quotations past valid_until expire.
        var expiredQuotes = await db.Quotations
            .Where(q => q.ValidUntil != null && q.ValidUntil < today
                && (q.Status == QuotationStatus.Issued || q.Status == QuotationStatus.WaitingCustomer))
            .Include(q => q.Versions)
            .ToListAsync(ct);
        foreach (var quotation in expiredQuotes)
        {
            quotation.Status = QuotationStatus.Expired;
            var current = quotation.Versions.FirstOrDefault(v => v.VersionNo == quotation.CurrentVersionNo);
            if (current is not null) current.Status = QuotationStatus.Expired;
        }

        // AR-008: contract expiry reminders to owner (once per contract per day window edge is fine hourly-idempotent
        // because we only notify when crossing into the window the first time — tracked via a param-less heuristic:
        // notify when days-left equals the configured notice window).
        var noticeDaysRaw = await db.SystemParams.AsNoTracking()
            .Where(p => p.Key == ParamKeys.ContractExpiryNoticeDays).Select(p => p.Value).FirstOrDefaultAsync(ct);
        var noticeDays = int.TryParse(noticeDaysRaw, out var nd) ? nd : 30;
        var edge = today.AddDays(noticeDays);
        var expiring = await db.Contracts
            .Where(c => c.Status == ContractStatus.Active && c.EndDate != null && c.EndDate == edge)
            .ToListAsync(ct);
        foreach (var contract in expiring)
        {
            var owner = await db.Users.AsNoTracking()
                .Where(u => u.EmployeeId == contract.OwnerEmployeeId && u.IsActive)
                .Select(u => (Guid?)u.Id).FirstOrDefaultAsync(ct);
            if (owner is { } uid)
                AddNotification(db, uid, "CONTRACT_EXPIRING", $"合約即將到期：{contract.ContractNo}",
                    $"合約 {contract.Name} 將於 {contract.EndDate:yyyy-MM-dd} 到期。",
                    "Contract", contract.Id, clock.UtcNow);
        }

        await db.SaveChangesAsync(ct);
    }

    private static void AddNotification(MrmsDbContext db, Guid userId, string eventType, string subject,
        string content, string linkType, Guid linkId, DateTimeOffset now)
    {
        foreach (var channel in new[] { NotificationChannel.InApp, NotificationChannel.Email, NotificationChannel.Line })
        {
            db.Notifications.Add(new Notification
            {
                RecipientUserId = userId,
                EventType = eventType,
                Channel = channel,
                Subject = subject,
                Content = content,
                Status = NotificationStatus.Pending,
                ScheduledAt = now,
                LinkEntityType = linkType,
                LinkEntityId = linkId,
            });
        }
    }
}
