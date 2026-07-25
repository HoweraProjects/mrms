namespace Mrms.Application.Common;

/// <summary>Canonical machine-readable error codes surfaced in the API error envelope.</summary>
public static class ErrorCodes
{
    public const string Validation = "VALIDATION_ERROR";
    public const string Unauthenticated = "UNAUTHENTICATED";
    public const string Forbidden = "FORBIDDEN";
    public const string PasswordChangeRequired = "PASSWORD_CHANGE_REQUIRED";
    public const string NotFound = "NOT_FOUND";
    public const string Conflict = "CONFLICT";
    public const string Duplicate = "DUPLICATE";
    public const string ConcurrencyConflict = "CONCURRENCY_CONFLICT";
    public const string AccountLocked = "ACCOUNT_LOCKED";
    public const string InvalidCredentials = "INVALID_CREDENTIALS";
    public const string BusinessRule = "BUSINESS_RULE_VIOLATION";
    public const string Internal = "INTERNAL_ERROR";
}

/// <summary>A field-level validation detail (surfaced under error.details).</summary>
public sealed record ErrorDetail(string Field, string Message);

/// <summary>Application error carrying an HTTP status, a stable code, and optional field details.</summary>
public class AppException : Exception
{
    public int StatusCode { get; }
    public string Code { get; }
    public IReadOnlyList<ErrorDetail> Details { get; }

    public AppException(int statusCode, string code, string message, IReadOnlyList<ErrorDetail>? details = null)
        : base(message)
    {
        StatusCode = statusCode;
        Code = code;
        Details = details ?? Array.Empty<ErrorDetail>();
    }

    public static AppException NotFound(string message = "找不到資料") => new(404, ErrorCodes.NotFound, message);
    public static AppException Forbidden(string message = "沒有權限執行此操作") => new(403, ErrorCodes.Forbidden, message);
    public static AppException Unauthenticated(string message = "尚未登入或憑證無效") => new(401, ErrorCodes.Unauthenticated, message);
    public static AppException Conflict(string message, string code = ErrorCodes.Conflict) => new(409, code, message);
    public static AppException Business(string message) => new(422, ErrorCodes.BusinessRule, message);

    public static AppException Validation(string message, IReadOnlyList<ErrorDetail>? details = null)
        => new(400, ErrorCodes.Validation, message, details);
}
