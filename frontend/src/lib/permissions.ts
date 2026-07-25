/**
 * Permission registry (client mirror of the backend registry).
 * Codes are `<Module>.<Action>` strings, e.g. `MasterData.View`.
 */

export const MODULES = [
  'Dashboard',
  'RepairCase',
  'DeviceRepair',
  'Quotation',
  'Outsourcing',
  'SpareReplacement',
  'CustomerContract',
  'MasterData',
  'PermissionMgmt',
  'AuditLog',
] as const;
export type Module = (typeof MODULES)[number];

export const ACTIONS = [
  'View',
  'Create',
  'Edit',
  'Delete',
  'Submit',
  'Approve',
  'Export',
  'Upload',
  'Download',
  'ViewAudit',
  'ManageMaster',
  'ManagePermission',
] as const;
export type Action = (typeof ACTIONS)[number];

export type PermissionCode = `${Module}.${Action}`;

/** Convenience builder so callers get compile-time checking on module/action. */
export function perm(module: Module, action: Action): PermissionCode {
  return `${module}.${action}` as PermissionCode;
}

/** The specific codes referenced by the UI. */
export const PERM = {
  DashboardView: 'Dashboard.View',
  MasterDataView: 'MasterData.View',
  MasterDataCreate: 'MasterData.Create',
  MasterDataEdit: 'MasterData.Edit',
  MasterDataDelete: 'MasterData.Delete',
  MasterDataManage: 'MasterData.ManageMaster',
  PermissionView: 'PermissionMgmt.View',
  PermissionCreate: 'PermissionMgmt.Create',
  PermissionEdit: 'PermissionMgmt.Edit',
  PermissionDelete: 'PermissionMgmt.Delete',
  PermissionManage: 'PermissionMgmt.ManagePermission',
  AuditLogView: 'AuditLog.View',
  AuditLogViewAudit: 'AuditLog.ViewAudit',
  // Repair cases
  RepairCaseView: 'RepairCase.View',
  RepairCaseCreate: 'RepairCase.Create',
  RepairCaseEdit: 'RepairCase.Edit',
  RepairCaseSubmit: 'RepairCase.Submit',
  RepairCaseExport: 'RepairCase.Export',
  // Device repair
  DeviceRepairView: 'DeviceRepair.View',
  DeviceRepairCreate: 'DeviceRepair.Create',
  DeviceRepairEdit: 'DeviceRepair.Edit',
  // Quotations
  QuotationView: 'Quotation.View',
  QuotationCreate: 'Quotation.Create',
  QuotationEdit: 'Quotation.Edit',
  QuotationSubmit: 'Quotation.Submit',
  QuotationApprove: 'Quotation.Approve',
  // Outsourcing
  OutsourcingView: 'Outsourcing.View',
  OutsourcingCreate: 'Outsourcing.Create',
  OutsourcingEdit: 'Outsourcing.Edit',
  OutsourcingSubmit: 'Outsourcing.Submit',
  // Spare / replacement
  SpareView: 'SpareReplacement.View',
  SpareCreate: 'SpareReplacement.Create',
  SpareEdit: 'SpareReplacement.Edit',
  // Customer & contract
  CustomerContractView: 'CustomerContract.View',
  CustomerContractCreate: 'CustomerContract.Create',
  CustomerContractEdit: 'CustomerContract.Edit',
} satisfies Record<string, PermissionCode>;
