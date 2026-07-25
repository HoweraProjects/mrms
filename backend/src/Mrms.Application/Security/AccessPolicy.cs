using Mrms.Domain.Enums;

namespace Mrms.Application.Security;

/// <summary>The nine system role codes (SRS §4.1).</summary>
public static class RoleCodes
{
    public const string SysAdmin = "SYS_ADMIN";
    public const string Service = "SERVICE";
    public const string TechReceiver = "TECH_RECEIVER";
    public const string Technician = "TECHNICIAN";
    public const string TechManager = "TECH_MANAGER";
    public const string Warehouse = "WAREHOUSE";
    public const string Quotation = "QUOTATION";
    public const string Manager = "MANAGER";
    public const string Auditor = "AUDITOR";

    public static readonly string[] All =
    {
        SysAdmin, Service, TechReceiver, Technician, TechManager, Warehouse, Quotation, Manager, Auditor,
    };
}

public sealed record RoleDefinition(string Code, string Name, string Description, DataScope DataScope);

/// <summary>
/// Authoritative access model derived from SRS §4. Single source of truth for the permission catalogue,
/// the role definitions and the role→permission grant matrix (§4.4). Both the DB seeder and runtime
/// authorization derive from this — never invent codes elsewhere.
///
/// Assumption (AI-004): the SRS matrix uses single letters (V/C/E/D/S/A/X/L). "VCIES" for SERVICE on
/// 送修案件 is read as V,C,E,S (stray "I" treated as a typo). Per-role default data scopes are inferred
/// from role intent since §4.2 lists the scopes but does not bind them per role. Upload/Download grants
/// are deferred to the Attachment sprint (only SYS_ADMIN holds them in Sprint 1).
/// </summary>
public static class AccessPolicy
{
    /// <summary>Which actions form a valid permission for each module (the catalogue).</summary>
    public static readonly IReadOnlyDictionary<PermissionModule, PermissionAction[]> ModuleActions =
        new Dictionary<PermissionModule, PermissionAction[]>
        {
            [PermissionModule.Dashboard] = new[] { PermissionAction.View },
            [PermissionModule.RepairCase] = new[]
            {
                PermissionAction.View, PermissionAction.Create, PermissionAction.Edit, PermissionAction.Delete,
                PermissionAction.Submit, PermissionAction.Approve, PermissionAction.Export,
                PermissionAction.Upload, PermissionAction.Download,
            },
            [PermissionModule.DeviceRepair] = new[]
            {
                PermissionAction.View, PermissionAction.Create, PermissionAction.Edit, PermissionAction.Approve,
                PermissionAction.Export, PermissionAction.Upload, PermissionAction.Download,
            },
            [PermissionModule.Quotation] = new[]
            {
                PermissionAction.View, PermissionAction.Create, PermissionAction.Edit, PermissionAction.Delete,
                PermissionAction.Submit, PermissionAction.Approve, PermissionAction.Export,
                PermissionAction.Upload, PermissionAction.Download,
            },
            [PermissionModule.Outsourcing] = new[]
            {
                PermissionAction.View, PermissionAction.Create, PermissionAction.Edit, PermissionAction.Approve,
                PermissionAction.Export, PermissionAction.Upload, PermissionAction.Download,
            },
            [PermissionModule.SpareReplacement] = new[]
            {
                PermissionAction.View, PermissionAction.Create, PermissionAction.Edit, PermissionAction.Approve,
                PermissionAction.Export, PermissionAction.Upload, PermissionAction.Download,
            },
            [PermissionModule.CustomerContract] = new[]
            {
                PermissionAction.View, PermissionAction.Create, PermissionAction.Edit, PermissionAction.Delete,
                PermissionAction.Export, PermissionAction.Upload, PermissionAction.Download,
            },
            [PermissionModule.MasterData] = new[]
            {
                PermissionAction.View, PermissionAction.Create, PermissionAction.Edit, PermissionAction.Delete,
                PermissionAction.Export, PermissionAction.ManageMaster,
                PermissionAction.Upload, PermissionAction.Download, // device-master attachments (§16.1)
            },
            [PermissionModule.PermissionMgmt] = new[]
            {
                PermissionAction.View, PermissionAction.Create, PermissionAction.Edit, PermissionAction.Delete,
                PermissionAction.ManagePermission,
            },
            [PermissionModule.AuditLog] = new[]
            {
                PermissionAction.View, PermissionAction.ViewAudit, PermissionAction.Export,
            },
        };

    public static string Code(PermissionModule module, PermissionAction action) => $"{module}.{action}";

    public sealed record PermissionDef(string Code, PermissionModule Module, PermissionAction Action);

    /// <summary>Full permission catalogue (every valid module.action).</summary>
    public static IReadOnlyList<PermissionDef> AllPermissions { get; } =
        ModuleActions
            .SelectMany(kv => kv.Value.Select(a => new PermissionDef(Code(kv.Key, a), kv.Key, a)))
            .ToList();

    public static IReadOnlyList<RoleDefinition> Roles { get; } = new[]
    {
        new RoleDefinition(RoleCodes.SysAdmin, "系統管理員", "系統與安全管理，擁有全部權限", DataScope.All),
        new RoleDefinition(RoleCodes.Service, "客服／受理", "受理送修案件、維護客戶", DataScope.AssignedCustomers),
        new RoleDefinition(RoleCodes.TechReceiver, "技術點收", "技術點收與設備維修", DataScope.Department),
        new RoleDefinition(RoleCodes.Technician, "維修工程師", "執行設備維修作業", DataScope.Self),
        new RoleDefinition(RoleCodes.TechManager, "技術主管", "技術部門管理、審核與委外", DataScope.Department),
        new RoleDefinition(RoleCodes.Warehouse, "倉管", "備品、替換與交付", DataScope.Department),
        new RoleDefinition(RoleCodes.Quotation, "報價人員", "報價建立、送出與版本管理", DataScope.Department),
        new RoleDefinition(RoleCodes.Manager, "主管", "跨部門檢視與稽核概覽", DataScope.Department),
        new RoleDefinition(RoleCodes.Auditor, "稽核", "唯讀檢視與稽核紀錄", DataScope.All),
    };

    // Matrix rows: module → (roleCode → action letters), per SRS §4.4.
    // Legend: V=View C=Create E=Edit D=Delete S=Submit A=Approve X=Export L=ViewAudit.
    private static readonly Dictionary<PermissionModule, Dictionary<string, string>> Matrix = new()
    {
        [PermissionModule.Dashboard] = Row(all: "V"),
        [PermissionModule.RepairCase] = new()
        {
            [RoleCodes.SysAdmin] = "VCEDSA", [RoleCodes.Service] = "VCES", [RoleCodes.TechReceiver] = "VE",
            [RoleCodes.Technician] = "VE", [RoleCodes.TechManager] = "VEA", [RoleCodes.Warehouse] = "VE",
            [RoleCodes.Quotation] = "V", [RoleCodes.Manager] = "V", [RoleCodes.Auditor] = "VL",
        },
        [PermissionModule.DeviceRepair] = new()
        {
            [RoleCodes.SysAdmin] = "VCE", [RoleCodes.Service] = "VCE", [RoleCodes.TechReceiver] = "VEA",
            [RoleCodes.Technician] = "VEA", [RoleCodes.TechManager] = "VEA", [RoleCodes.Warehouse] = "VE",
            [RoleCodes.Quotation] = "V", [RoleCodes.Manager] = "V", [RoleCodes.Auditor] = "VL",
        },
        [PermissionModule.Quotation] = new()
        {
            [RoleCodes.SysAdmin] = "VCE", [RoleCodes.Service] = "V", [RoleCodes.TechReceiver] = "V",
            [RoleCodes.Technician] = "V", [RoleCodes.TechManager] = "V", [RoleCodes.Warehouse] = "V",
            [RoleCodes.Quotation] = "VCEDSA", [RoleCodes.Manager] = "V", [RoleCodes.Auditor] = "VL",
        },
        [PermissionModule.Outsourcing] = new()
        {
            [RoleCodes.SysAdmin] = "VCE", [RoleCodes.Service] = "V", [RoleCodes.TechReceiver] = "VE",
            [RoleCodes.Technician] = "VE", [RoleCodes.TechManager] = "VEA", [RoleCodes.Warehouse] = "VE",
            [RoleCodes.Quotation] = "V", [RoleCodes.Manager] = "V", [RoleCodes.Auditor] = "VL",
        },
        [PermissionModule.SpareReplacement] = new()
        {
            [RoleCodes.SysAdmin] = "VCE", [RoleCodes.Service] = "V", [RoleCodes.TechReceiver] = "V",
            [RoleCodes.Technician] = "V", [RoleCodes.TechManager] = "VEA", [RoleCodes.Warehouse] = "VCEA",
            [RoleCodes.Quotation] = "V", [RoleCodes.Manager] = "V", [RoleCodes.Auditor] = "VL",
        },
        [PermissionModule.CustomerContract] = new()
        {
            [RoleCodes.SysAdmin] = "VCE", [RoleCodes.Service] = "VCE", [RoleCodes.TechReceiver] = "V",
            [RoleCodes.Technician] = "V", [RoleCodes.TechManager] = "V", [RoleCodes.Warehouse] = "V",
            [RoleCodes.Quotation] = "V", [RoleCodes.Manager] = "V", [RoleCodes.Auditor] = "VL",
        },
        [PermissionModule.MasterData] = new()
        {
            [RoleCodes.SysAdmin] = "VCE", [RoleCodes.Service] = "V", [RoleCodes.TechReceiver] = "V",
            [RoleCodes.Technician] = "V", [RoleCodes.TechManager] = "V", [RoleCodes.Warehouse] = "V",
            [RoleCodes.Quotation] = "V", [RoleCodes.Manager] = "V", [RoleCodes.Auditor] = "VL",
        },
        [PermissionModule.PermissionMgmt] = new()
        {
            [RoleCodes.SysAdmin] = "VCE", [RoleCodes.Manager] = "V", [RoleCodes.Auditor] = "L",
        },
        [PermissionModule.AuditLog] = new()
        {
            [RoleCodes.SysAdmin] = "VLX", [RoleCodes.TechManager] = "VL",
            [RoleCodes.Manager] = "VLX", [RoleCodes.Auditor] = "VLX",
        },
    };

    private static Dictionary<string, string> Row(string all) =>
        RoleCodes.All.ToDictionary(r => r, _ => all);

    private static PermissionAction? FromLetter(char c) => c switch
    {
        'V' => PermissionAction.View,
        'C' => PermissionAction.Create,
        'E' => PermissionAction.Edit,
        'D' => PermissionAction.Delete,
        'S' => PermissionAction.Submit,
        'A' => PermissionAction.Approve,
        'X' => PermissionAction.Export,
        'L' => PermissionAction.ViewAudit,
        _ => null,
    };

    /// <summary>Grant map: role code → set of permission codes. SYS_ADMIN receives the whole catalogue.</summary>
    public static IReadOnlyDictionary<string, IReadOnlySet<string>> RoleGrants { get; } = BuildGrants();

    private static IReadOnlyDictionary<string, IReadOnlySet<string>> BuildGrants()
    {
        var result = new Dictionary<string, HashSet<string>>();
        foreach (var role in RoleCodes.All)
            result[role] = new HashSet<string>(StringComparer.Ordinal);

        // SYS_ADMIN => every permission.
        foreach (var p in AllPermissions)
            result[RoleCodes.SysAdmin].Add(p.Code);

        foreach (var (module, roleLetters) in Matrix)
        {
            var valid = ModuleActions[module].ToHashSet();
            foreach (var (role, letters) in roleLetters)
            {
                if (role == RoleCodes.SysAdmin) continue; // already fully granted
                foreach (var ch in letters)
                {
                    var action = FromLetter(ch);
                    if (action is null || !valid.Contains(action.Value)) continue;
                    result[role].Add(Code(module, action.Value));
                }
            }
        }

        // SYS_ADMIN also holds the explicit management actions.
        result[RoleCodes.SysAdmin].Add(Code(PermissionModule.MasterData, PermissionAction.ManageMaster));
        result[RoleCodes.SysAdmin].Add(Code(PermissionModule.PermissionMgmt, PermissionAction.ManagePermission));

        // Attachment derivation (Assumption, AI-004): §4.4 has no Upload/Download columns, so grants
        // derive from the matrix — Edit on a module ⇒ Upload, View ⇒ Download, where the catalogue
        // defines those actions for the module (§16.2 權限控管).
        foreach (var (module, actions) in ModuleActions)
        {
            var hasUpload = actions.Contains(PermissionAction.Upload);
            var hasDownload = actions.Contains(PermissionAction.Download);
            if (!hasUpload && !hasDownload) continue;
            foreach (var role in RoleCodes.All)
            {
                if (role == RoleCodes.SysAdmin) continue;
                var grants = result[role];
                if (hasUpload && grants.Contains(Code(module, PermissionAction.Edit)))
                    grants.Add(Code(module, PermissionAction.Upload));
                if (hasDownload && grants.Contains(Code(module, PermissionAction.View)))
                    grants.Add(Code(module, PermissionAction.Download));
            }
        }

        return result.ToDictionary(kv => kv.Key, kv => (IReadOnlySet<string>)kv.Value);
    }
}
