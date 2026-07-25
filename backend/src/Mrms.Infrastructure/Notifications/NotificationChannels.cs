using System.Net;
using System.Net.Http.Json;
using System.Net.Mail;
using Microsoft.Extensions.Logging;
using Mrms.Domain.Enums;
using Mrms.Domain.Notifications;

namespace Mrms.Infrastructure.Notifications;

/// <summary>Provider pattern (§17.1): one implementation per delivery channel.</summary>
public interface INotificationChannelProvider
{
    NotificationChannel Channel { get; }
    bool Enabled { get; }
    /// <summary>Delivers one notification. Throws on transient failure (dispatcher retries).</summary>
    Task SendAsync(Notification notification, string? recipientEmail, CancellationToken ct);
}

/// <summary>In-app channel: the row itself is the inbox entry — delivery is a no-op.</summary>
public sealed class InAppChannelProvider : INotificationChannelProvider
{
    public NotificationChannel Channel => NotificationChannel.InApp;
    public bool Enabled => true;
    public Task SendAsync(Notification notification, string? recipientEmail, CancellationToken ct) => Task.CompletedTask;
}

public sealed class EmailOptions
{
    public bool Enabled { get; set; }
    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;
    public string? Username { get; set; }
    public string? Password { get; set; }
    public string From { get; set; } = "mrms@example.com";
    public bool UseSsl { get; set; } = true;
}

public sealed class EmailChannelProvider : INotificationChannelProvider
{
    private readonly EmailOptions _options;
    public EmailChannelProvider(EmailOptions options) => _options = options;

    public NotificationChannel Channel => NotificationChannel.Email;
    public bool Enabled => _options.Enabled && _options.Host.Length > 0;

    public async Task SendAsync(Notification notification, string? recipientEmail, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(recipientEmail))
            throw new InvalidOperationException("收件人無 Email");
        using var client = new SmtpClient(_options.Host, _options.Port)
        {
            EnableSsl = _options.UseSsl,
            Credentials = string.IsNullOrEmpty(_options.Username)
                ? null
                : new NetworkCredential(_options.Username, _options.Password),
        };
        using var message = new MailMessage(_options.From, recipientEmail, notification.Subject, notification.Content);
        await client.SendMailAsync(message, ct);
    }
}

public sealed class LineOptions
{
    public bool Enabled { get; set; }
    /// <summary>LINE Messaging API channel access token (push API; Phase 1 one-way §17.4).</summary>
    public string ChannelAccessToken { get; set; } = string.Empty;
    /// <summary>Fallback recipient LINE userId used when per-user ids are not yet mapped.</summary>
    public string? DefaultRecipientId { get; set; }
    public string ApiBase { get; set; } = "https://api.line.me";
}

public sealed class LineChannelProvider : INotificationChannelProvider
{
    private readonly LineOptions _options;
    private readonly IHttpClientFactory _httpFactory;
    private readonly ILogger<LineChannelProvider> _logger;

    public LineChannelProvider(LineOptions options, IHttpClientFactory httpFactory, ILogger<LineChannelProvider> logger)
    {
        _options = options;
        _httpFactory = httpFactory;
        _logger = logger;
    }

    public NotificationChannel Channel => NotificationChannel.Line;
    public bool Enabled => _options.Enabled && _options.ChannelAccessToken.Length > 0;

    public async Task SendAsync(Notification notification, string? recipientEmail, CancellationToken ct)
    {
        var to = _options.DefaultRecipientId;
        if (string.IsNullOrWhiteSpace(to))
            throw new InvalidOperationException("尚未設定 LINE 收件對象");

        var client = _httpFactory.CreateClient("line");
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{_options.ApiBase}/v2/bot/message/push");
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", _options.ChannelAccessToken);
        request.Content = JsonContent.Create(new
        {
            to,
            messages = new[] { new { type = "text", text = $"{notification.Subject}\n{notification.Content}" } },
        });
        var response = await client.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(ct);
            _logger.LogWarning("LINE push failed {Status}: {Body}", response.StatusCode, body);
            throw new InvalidOperationException($"LINE push failed: {(int)response.StatusCode}");
        }
    }
}
