using Mrms.Application.Common;

namespace Mrms.Api.Common;

/// <summary>Pagination metadata block of the success envelope.</summary>
public sealed record ApiMeta(int Page, int PageSize, int Total, int TotalPages);

/// <summary>Success envelope: { success, data, meta? }.</summary>
public sealed record ApiResponse<T>(bool Success, T Data, ApiMeta? Meta = null);

/// <summary>Error block.</summary>
public sealed record ApiErrorBody(string Code, string Message, IReadOnlyList<ErrorDetail>? Details = null);

/// <summary>Error envelope: { success:false, error }.</summary>
public sealed record ApiErrorResponse(ApiErrorBody Error)
{
    public bool Success => false;
    public static ApiErrorResponse Of(string code, string message, IReadOnlyList<ErrorDetail>? details = null)
        => new(new ApiErrorBody(code, message, details));
}

/// <summary>Envelope factory helpers.</summary>
public static class Envelope
{
    public static ApiResponse<T> Ok<T>(T data) => new(true, data);

    public static ApiResponse<PagedResult<T>> Paged<T>(PagedResult<T> page) =>
        new(true, page, new ApiMeta(page.Page, page.PageSize, page.Total, page.TotalPages));
}
