namespace Mrms.Api.Middleware;

/// <summary>Assigns/propagates an X-Request-ID for correlation across logs and the response.</summary>
public sealed class RequestIdMiddleware
{
    public const string HeaderName = "X-Request-ID";
    private readonly RequestDelegate _next;

    public RequestIdMiddleware(RequestDelegate next) => _next = next;

    public async Task Invoke(HttpContext context)
    {
        var requestId = context.Request.Headers.TryGetValue(HeaderName, out var incoming) && !string.IsNullOrWhiteSpace(incoming)
            ? incoming.ToString()
            : Guid.NewGuid().ToString("N");

        context.Items[HeaderName] = requestId;
        context.Response.Headers[HeaderName] = requestId;
        await _next(context);
    }
}
