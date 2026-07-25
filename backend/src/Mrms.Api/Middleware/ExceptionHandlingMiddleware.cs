using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mrms.Api.Common;
using Mrms.Application.Common;

namespace Mrms.Api.Middleware;

/// <summary>Translates exceptions into the standard error envelope with a stable code + HTTP status.</summary>
public sealed class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public ExceptionHandlingMiddleware(RequestDelegate next, ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task Invoke(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (AppException ex)
        {
            await Write(context, ex.StatusCode, ApiErrorResponse.Of(ex.Code, ex.Message, ex.Details));
        }
        catch (DbUpdateConcurrencyException)
        {
            await Write(context, 409,
                ApiErrorResponse.Of(ErrorCodes.ConcurrencyConflict, "資料已被其他人修改，請重新載入"));
        }
        catch (DbUpdateException ex) when (IsUniqueViolation(ex))
        {
            await Write(context, 409, ApiErrorResponse.Of(ErrorCodes.Duplicate, "資料重複，違反唯一性限制"));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unhandled exception");
            await Write(context, 500, ApiErrorResponse.Of(ErrorCodes.Internal, "系統發生未預期的錯誤"));
        }
    }

    private static bool IsUniqueViolation(DbUpdateException ex)
        => ex.InnerException?.GetType().Name == "PostgresException"
           && (ex.InnerException.Message.Contains("duplicate key") || ex.InnerException.Message.Contains("23505"));

    private static async Task Write(HttpContext context, int status, ApiErrorResponse body)
    {
        if (context.Response.HasStarted) return;
        context.Response.Clear();
        context.Response.StatusCode = status;
        context.Response.ContentType = "application/json; charset=utf-8";
        await context.Response.WriteAsync(JsonSerializer.Serialize(body, Json));
    }
}
