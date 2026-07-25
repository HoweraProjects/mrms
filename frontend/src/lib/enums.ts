/**
 * Central enum → zh-TW label dictionary (SRS §: single source of truth for labels).
 * Add new enum groups here so labels stay consistent across the app.
 */

export type LabelDict<T extends string = string> = Record<T, string>;

/** Generic active/inactive status used by master data. */
export type ActiveStatus = 'ACTIVE' | 'INACTIVE';
export const ACTIVE_STATUS_LABELS: LabelDict<ActiveStatus> = {
  ACTIVE: '啟用',
  INACTIVE: '停用',
};

/** User account status. */
export type UserStatus = 'ACTIVE' | 'DISABLED' | 'LOCKED';
export const USER_STATUS_LABELS: LabelDict<UserStatus> = {
  ACTIVE: '啟用',
  DISABLED: '停用',
  LOCKED: '鎖定',
};

/** Data scope for a user (row-level visibility, SRS §22). */
export type DataScope = 'ALL' | 'DEPARTMENT' | 'SELF';
export const DATA_SCOPE_LABELS: LabelDict<DataScope> = {
  ALL: '全部',
  DEPARTMENT: '所屬部門',
  SELF: '僅本人',
};

/** Audit log action kinds. */
export type AuditAction =
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'LOGIN'
  | 'LOGOUT'
  | 'EXPORT'
  | 'APPROVE'
  | 'SUBMIT';
export const AUDIT_ACTION_LABELS: LabelDict<AuditAction> = {
  CREATE: '新增',
  UPDATE: '修改',
  DELETE: '刪除',
  LOGIN: '登入',
  LOGOUT: '登出',
  EXPORT: '匯出',
  APPROVE: '核准',
  SUBMIT: '送審',
};

// ---------------------------------------------------------------------------
// Repair-domain enums (SRS v3.1.5). Values over JSON are PascalCase strings
// exactly as defined by the backend (e.g. "WaitingCustomer").
// ---------------------------------------------------------------------------

/** Badge tone used by <EnumBadge/>; maps to Badge variants in ui/badge. */
export type BadgeTone =
  | 'default'
  | 'secondary'
  | 'destructive'
  | 'outline'
  | 'success'
  | 'muted'
  | 'warning'
  | 'info';
export type ToneDict<T extends string = string> = Record<T, BadgeTone>;

/** Per-device repair status (SRS §21). */
export type DeviceRepairStatus =
  | 'PendingReceipt'
  | 'Received'
  | 'Repairing'
  | 'Outsourced'
  | 'WaitingCustomer'
  | 'Completed'
  | 'Delivered'
  | 'Cancelled';
export const DEVICE_REPAIR_STATUS_LABELS: LabelDict<DeviceRepairStatus> = {
  PendingReceipt: '待點收',
  Received: '已收件',
  Repairing: '維修中',
  Outsourced: '委外中',
  WaitingCustomer: '待客戶確認',
  Completed: '已完成',
  Delivered: '已交件',
  Cancelled: '已取消',
};
export const DEVICE_REPAIR_STATUS_TONES: ToneDict<DeviceRepairStatus> = {
  PendingReceipt: 'muted',
  Received: 'info',
  Repairing: 'warning',
  Outsourced: 'secondary',
  WaitingCustomer: 'outline',
  Completed: 'success',
  Delivered: 'default',
  Cancelled: 'destructive',
};

/** Repair-case (header) status. */
export type CaseStatus =
  | 'Draft'
  | 'Submitted'
  | 'Received'
  | 'InProgress'
  | 'PartiallyCompleted'
  | 'Completed'
  | 'Delivered'
  | 'Cancelled';
export const CASE_STATUS_LABELS: LabelDict<CaseStatus> = {
  Draft: '草稿',
  Submitted: '已送出',
  Received: '已點收',
  InProgress: '進行中',
  PartiallyCompleted: '部分完成',
  Completed: '全部完成',
  Delivered: '已交件',
  Cancelled: '已取消',
};
export const CASE_STATUS_TONES: ToneDict<CaseStatus> = {
  Draft: 'muted',
  Submitted: 'info',
  Received: 'secondary',
  InProgress: 'warning',
  PartiallyCompleted: 'outline',
  Completed: 'success',
  Delivered: 'default',
  Cancelled: 'destructive',
};

/** How a device is repaired. */
export type RepairMethod = 'Internal' | 'Outsourced';
export const REPAIR_METHOD_LABELS: LabelDict<RepairMethod> = {
  Internal: '自修',
  Outsourced: '委外',
};
export const REPAIR_METHOD_TONES: ToneDict<RepairMethod> = {
  Internal: 'info',
  Outsourced: 'secondary',
};

/** Quotation lifecycle status. */
export type QuotationStatus =
  | 'Draft'
  | 'Issued'
  | 'WaitingCustomer'
  | 'Accepted'
  | 'Rejected'
  | 'Expired'
  | 'Superseded';
export const QUOTATION_STATUS_LABELS: LabelDict<QuotationStatus> = {
  Draft: '草稿',
  Issued: '已送出',
  WaitingCustomer: '待客戶確認',
  Accepted: '已接受',
  Rejected: '已拒絕',
  Expired: '已失效',
  Superseded: '已作廢',
};
export const QUOTATION_STATUS_TONES: ToneDict<QuotationStatus> = {
  Draft: 'muted',
  Issued: 'info',
  WaitingCustomer: 'warning',
  Accepted: 'success',
  Rejected: 'destructive',
  Expired: 'muted',
  Superseded: 'secondary',
};

/** Quotation version type. */
export type QuotationType = 'Original' | 'Additional' | 'Adjustment';
export const QUOTATION_TYPE_LABELS: LabelDict<QuotationType> = {
  Original: '原始',
  Additional: '追加',
  Adjustment: '調整',
};
export const QUOTATION_TYPE_TONES: ToneDict<QuotationType> = {
  Original: 'secondary',
  Additional: 'info',
  Adjustment: 'warning',
};

/** Outsourcing order status. */
export type OutsourcingStatus =
  | 'Draft'
  | 'Sent'
  | 'VendorRepairing'
  | 'WaitingReturn'
  | 'Returned'
  | 'Completed'
  | 'Cancelled';
export const OUTSOURCING_STATUS_LABELS: LabelDict<OutsourcingStatus> = {
  Draft: '草稿',
  Sent: '已送出',
  VendorRepairing: '廠商維修中',
  WaitingReturn: '待回件',
  Returned: '已回件',
  Completed: '已完成',
  Cancelled: '已取消',
};
export const OUTSOURCING_STATUS_TONES: ToneDict<OutsourcingStatus> = {
  Draft: 'muted',
  Sent: 'info',
  VendorRepairing: 'warning',
  WaitingReturn: 'outline',
  Returned: 'secondary',
  Completed: 'success',
  Cancelled: 'destructive',
};

/** Spare device status. */
export type SpareDeviceStatus =
  | 'Available'
  | 'Loaned'
  | 'Repairing'
  | 'Outsourced'
  | 'Transferred'
  | 'Scrapped';
export const SPARE_DEVICE_STATUS_LABELS: LabelDict<SpareDeviceStatus> = {
  Available: '可用',
  Loaned: '借出中',
  Repairing: '維修中',
  Outsourced: '委外中',
  Transferred: '已移轉',
  Scrapped: '報廢',
};
export const SPARE_DEVICE_STATUS_TONES: ToneDict<SpareDeviceStatus> = {
  Available: 'success',
  Loaned: 'warning',
  Repairing: 'info',
  Outsourced: 'secondary',
  Transferred: 'muted',
  Scrapped: 'destructive',
};

/** Customer contract status. */
export type ContractStatus = 'Draft' | 'Active' | 'Expired' | 'Terminated';
export const CONTRACT_STATUS_LABELS: LabelDict<ContractStatus> = {
  Draft: '草稿',
  Active: '生效中',
  Expired: '已到期',
  Terminated: '已終止',
};
export const CONTRACT_STATUS_TONES: ToneDict<ContractStatus> = {
  Draft: 'muted',
  Active: 'success',
  Expired: 'warning',
  Terminated: 'destructive',
};

/** Look up a label with a graceful fallback to the raw value. */
export function labelOf<T extends string>(dict: LabelDict<T>, value: T | string | null | undefined): string {
  if (value == null) return '—';
  return (dict as LabelDict)[value] ?? value;
}

/** Look up a badge tone with a graceful fallback. */
export function toneOf<T extends string>(dict: ToneDict<T>, value: T | string | null | undefined): BadgeTone {
  if (value == null) return 'muted';
  return (dict as ToneDict)[value] ?? 'muted';
}
