using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mrms.Api.Authorization;
using Mrms.Application.Abstractions;
using Mrms.Application.Common;
using Mrms.Application.CustomerContract;
using Mrms.Application.Dashboard;
using Mrms.Application.MasterData.Devices;
using Mrms.Application.Notifications;

namespace Mrms.Api.Controllers;

[Route("api/devices")]
public sealed class DevicesController : ApiControllerBase
{
    private readonly DeviceService _service;
    public DevicesController(DeviceService service) => _service = service;

    [HasPermission("MasterData.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] PageRequest page, [FromQuery] Guid? customerId, CancellationToken ct)
        => PagedEnvelope(await _service.ListAsync(page, customerId, ct));

    [HasPermission("MasterData.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _service.GetAsync(id, ct));

    [HasPermission("MasterData.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] UpsertDeviceRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _service.CreateAsync(request, ct) });

    [HasPermission("MasterData.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpsertDeviceRequest request, CancellationToken ct)
    {
        await _service.UpdateAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("MasterData.Delete")]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await _service.DeleteAsync(id, ct);
        return OkEnvelope(new { id });
    }

    /// <summary>設備履歷 — full repair history for this serial.</summary>
    [HasPermission("MasterData.View")]
    [HttpGet("{id:guid}/history")]
    public async Task<IActionResult> History(Guid id, CancellationToken ct)
        => OkEnvelope(await _service.HistoryAsync(id, ct));
}

[Route("api/contracts")]
public sealed class ContractsController : ApiControllerBase
{
    private readonly ContractService _service;
    public ContractsController(ContractService service) => _service = service;

    [HasPermission("CustomerContract.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] ContractFilter filter, CancellationToken ct)
        => PagedEnvelope(await _service.ListAsync(filter, ct));

    [HasPermission("CustomerContract.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _service.GetAsync(id, ct));

    [HasPermission("CustomerContract.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateContractRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _service.CreateAsync(request, ct) });

    [HasPermission("CustomerContract.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateContractRequest request, CancellationToken ct)
    {
        await _service.UpdateAsync(id, request, ct);
        return OkEnvelope(new { id });
    }
}

[Route("api/notifications")]
[Authorize]
public sealed class NotificationsController : ApiControllerBase
{
    private readonly NotificationService _service;
    public NotificationsController(NotificationService service) => _service = service;

    [HttpGet]
    public async Task<IActionResult> Inbox([FromQuery] PageRequest page, [FromQuery] bool unreadOnly = false, CancellationToken ct = default)
        => PagedEnvelope(await _service.MyInboxAsync(page, unreadOnly, ct));

    [HttpGet("unread-count")]
    public async Task<IActionResult> UnreadCount(CancellationToken ct)
        => OkEnvelope(new { count = await _service.UnreadCountAsync(ct) });

    [HttpPost("{id:guid}/read")]
    public async Task<IActionResult> MarkRead(Guid id, CancellationToken ct)
    {
        await _service.MarkReadAsync(id, ct);
        return OkEnvelope(new { id });
    }

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead(CancellationToken ct)
    {
        await _service.MarkAllReadAsync(ct);
        return OkEnvelope(new { done = true });
    }
}

[Route("api/dashboard")]
public sealed class DashboardController : ApiControllerBase
{
    private readonly DashboardService _service;
    public DashboardController(DashboardService service) => _service = service;

    [HasPermission("Dashboard.View")]
    [HttpGet("cards")]
    public async Task<IActionResult> Cards(CancellationToken ct)
        => OkEnvelope(await _service.CardsAsync(ct));

    [HasPermission("Dashboard.View")]
    [HttpGet("todo")]
    public async Task<IActionResult> Todo(CancellationToken ct)
        => OkEnvelope(await _service.TodoAsync(ct));

    [HasPermission("Dashboard.View")]
    [HttpGet("kpi")]
    public async Task<IActionResult> Kpi([FromQuery] DateOnly? from, [FromQuery] DateOnly? to, CancellationToken ct)
        => OkEnvelope(await _service.KpiAsync(from, to, ct));
}

[Route("api/system-params")]
public sealed class SystemParamsController : ApiControllerBase
{
    private readonly IAppDbContext _db;
    public SystemParamsController(IAppDbContext db) => _db = db;

    [HasPermission("PermissionMgmt.View")]
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct)
        => OkEnvelope(await _db.SystemParams.AsNoTracking().OrderBy(p => p.Key)
            .Select(p => new { p.Id, p.Key, p.Value, p.Description }).ToListAsync(ct));

    [HasPermission("PermissionMgmt.Edit")]
    [HttpPut("{key}")]
    public async Task<IActionResult> Update(string key, [FromBody] UpdateParamRequest request, CancellationToken ct)
    {
        var param = await _db.SystemParams.FirstOrDefaultAsync(p => p.Key == key, ct)
            ?? throw AppException.NotFound("找不到系統參數");
        param.Value = request.Value;
        await _db.SaveChangesAsync(ct);
        return OkEnvelope(new { key });
    }
}

public sealed record UpdateParamRequest(string Value);
