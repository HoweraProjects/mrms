namespace Mrms.Domain.Enums;

/// <summary>Data visibility scope for a role/grant (SRS §4.2).</summary>
public enum DataScope
{
    Self = 0,
    Department = 1,
    AssignedDepartments = 2,
    AssignedCustomers = 3,
    All = 4,
}

/// <summary>Permission action verbs (SRS §4.3).</summary>
public enum PermissionAction
{
    View = 0,
    Create = 1,
    Edit = 2,
    Delete = 3,
    Submit = 4,
    Approve = 5,
    Export = 6,
    Upload = 7,
    Download = 8,
    ViewAudit = 9,
    ManageMaster = 10,
    ManagePermission = 11,
}

/// <summary>Functional modules the permission matrix is expressed over (SRS §2.7 / §4.4).</summary>
public enum PermissionModule
{
    Dashboard = 0,
    RepairCase = 1,
    DeviceRepair = 2,
    Quotation = 3,
    Outsourcing = 4,
    SpareReplacement = 5,
    CustomerContract = 6,
    MasterData = 7,
    PermissionMgmt = 8,
    AuditLog = 9,
}
