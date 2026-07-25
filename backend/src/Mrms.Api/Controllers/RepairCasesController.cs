using System.Text;
using Microsoft.AspNetCore.Mvc;
using Mrms.Api.Authorization;
using Mrms.Application.Repair;

namespace Mrms.Api.Controllers;

[Route("api/repair-cases")]
public sealed class RepairCasesController : ApiControllerBase
{
    private readonly RepairCaseService _cases;
    private readonly RepairDeviceService _devices;

    public RepairCasesController(RepairCaseService cases, RepairDeviceService devices)
    {
        _cases = cases;
        _devices = devices;
    }

    [HasPermission("RepairCase.View")]
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] CaseFilter filter, CancellationToken ct)
        => PagedEnvelope(await _cases.ListAsync(filter, ct));

    [HasPermission("RepairCase.View")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Get(Guid id, CancellationToken ct)
        => OkEnvelope(await _cases.GetAsync(id, ct));

    [HasPermission("RepairCase.Create")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateCaseRequest request, CancellationToken ct)
        => CreatedEnvelope(new { id = await _cases.CreateAsync(request, ct) });

    [HasPermission("RepairCase.Edit")]
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateCaseRequest request, CancellationToken ct)
    {
        await _cases.UpdateAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    // ── §20.2 command APIs ────────────────────────────────────────────
    [HasPermission("RepairCase.Submit")]
    [HttpPost("{id:guid}/submit")]
    public async Task<IActionResult> Submit(Guid id, CancellationToken ct)
    {
        await _cases.SubmitAsync(id, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("RepairCase.Edit")]
    [HttpPost("{id:guid}/technical-receive")]
    public async Task<IActionResult> TechnicalReceive(Guid id, CancellationToken ct)
    {
        await _cases.TechnicalReceiveAsync(id, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("RepairCase.Edit")]
    [HttpPost("{id:guid}/devices/generate")]
    public async Task<IActionResult> GenerateDevices(Guid id, [FromBody] GenerateDevicesRequest request, CancellationToken ct)
        => OkEnvelope(new { ids = await _cases.GenerateDevicesAsync(id, request, ct) });

    [HasPermission("RepairCase.Edit")]
    [HttpPost("{id:guid}/deliver")]
    public async Task<IActionResult> Deliver(Guid id, [FromBody] DeliverRequest request, CancellationToken ct)
    {
        await _cases.DeliverAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    [HasPermission("RepairCase.Edit")]
    [HttpPost("{id:guid}/cancel")]
    public async Task<IActionResult> Cancel(Guid id, [FromBody] CancelRequest request, CancellationToken ct)
    {
        await _cases.CancelAsync(id, request, ct);
        return OkEnvelope(new { id });
    }

    /// <summary>CSV export of the filtered case list (§ Sprint 7 匯出; UTF-8 BOM for Excel).</summary>
    [HasPermission("RepairCase.Export")]
    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] CaseFilter filter, CancellationToken ct)
    {
        filter.Page = 1;
        filter.PageSize = 200;
        var sb = new StringBuilder();
        sb.AppendLine("送修單號,送修日期,客戶,案號,急件,狀態,設備數,已完成,維修中,已逾期,委外,含稅總額");
        while (true)
        {
            var page = await _cases.ListAsync(filter, ct);
            foreach (var c in page.Items)
            {
                var s = c.Summary;
                sb.AppendLine(string.Join(',',
                    Csv(c.RepairReceiptNo), c.ReceivedDate.ToString("yyyy-MM-dd"), Csv(c.CustomerName),
                    Csv(c.ProjectNo), c.IsUrgent ? "Y" : "N", c.CaseStatus, s.Total, s.Completed, s.Repairing,
                    s.Overdue, s.Outsourced, c.TotalGrossAmount));
            }
            if (page.Items.Count < filter.PageSize || filter.Page * filter.PageSize >= 5000) break;
            filter.Page += 1;
        }
        var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(sb.ToString())).ToArray();
        return File(bytes, "text/csv; charset=utf-8", $"repair-cases-{DateTime.UtcNow:yyyyMMddHHmm}.csv");
    }

    private static string Csv(string value)
        => value.Contains(',') || value.Contains('"')
            ? $"\"{value.Replace("\"", "\"\"")}\""
            : value;
}
