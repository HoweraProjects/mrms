using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Common;
using Mrms.Application.Common;

namespace Mrms.Api.Controllers;

[ApiController]
[Produces("application/json")]
public abstract class ApiControllerBase : ControllerBase
{
    protected IActionResult OkEnvelope<T>(T data) => Ok(Envelope.Ok(data));

    protected IActionResult PagedEnvelope<T>(PagedResult<T> page) => Ok(Envelope.Paged(page));

    protected IActionResult CreatedEnvelope<T>(T data) => StatusCode(StatusCodes.Status201Created, Envelope.Ok(data));
}
