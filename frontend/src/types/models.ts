import type {
  ActiveStatus,
  AuditAction,
  CaseStatus,
  ContractStatus,
  DataScope,
  DeviceRepairStatus,
  OutsourcingStatus,
  QuotationStatus,
  QuotationType,
  RepairMethod,
  SpareDeviceStatus,
  UserStatus,
} from '@/lib/enums';

/** Authenticated user profile returned by /auth endpoints. */
export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  email: string;
  mustChangePassword: boolean;
  dataScope: DataScope;
  roles: string[];
  permissions: string[];
}

export interface TokenPayload {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  user: AuthUser;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  taxId?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  address?: string | null;
  status: ActiveStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category?: string | null;
  model?: string | null;
  unit?: string | null;
  standardPrice?: number | null;
  status: ActiveStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  parentId?: string | null;
  managerName?: string | null;
  status: ActiveStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  isSystem?: boolean;
  permissions: string[];
}

export interface Permission {
  id: string;
  code: string;
  module: string;
  action: string;
  name?: string | null;
  description?: string | null;
}

export interface Employee {
  id: string;
  code: string;
  name: string;
  departmentId?: string | null;
  departmentName?: string | null;
  title?: string | null;
  email?: string | null;
  phone?: string | null;
  status: ActiveStatus;
}

export interface User {
  id: string;
  username: string;
  displayName: string;
  email: string;
  employeeId?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  dataScope: DataScope;
  status: UserStatus;
  mustChangePassword?: boolean;
  roles: string[];
  roleIds?: string[];
  lastLoginAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// Repair cases & devices (SRS §21)
// ---------------------------------------------------------------------------

/** Per-case device counters shown as summary chips. */
export interface RepairCaseSummary {
  total: number;
  completed: number;
  repairing: number;
  overdue: number;
  outsourced: number;
  directReplacement: number;
  spareLoaned: number;
  awaitingReturn: number;
  delivered: number;
  cancelled: number;
  waitingCustomer: number;
}

export interface RepairCaseDevice {
  id: string;
  lineNo: number;
  productId?: string | null;
  productName?: string | null;
  deviceId?: string | null;
  serialNumber?: string | null;
  estimatedCompletionDate?: string | null;
  actualCompletionDate?: string | null;
  repairStartedAt?: string | null;
  repairCompletedAt?: string | null;
  repairEmployeeId?: string | null;
  repairEmployeeName?: string | null;
  repairHours?: number | null;
  repairStatus: DeviceRepairStatus;
  repairSubStatus?: string | null;
  repairMethod?: RepairMethod | null;
  failureCause?: string | null;
  repairAction?: string | null;
  repairResult?: string | null;
  testResult?: string | null;
  note?: string | null;
  isOverdue: boolean;
  directReplacement: boolean;
  spareProvided: boolean;
  awaitingParts: boolean;
  awaitingVendorReturn: boolean;
  returned: boolean;
  version: number;
  // Present on the cross-case device list (/repair-case-devices):
  repairCaseId?: string;
  repairReceiptNo?: string | null;
  customerName?: string | null;
}

export interface RepairCase {
  id: string;
  repairReceiptNo: string;
  receivedDate?: string | null;
  customerId: string;
  customerName?: string | null;
  projectNo?: string | null;
  acceptedByEmployeeId?: string | null;
  acceptedByName?: string | null;
  technicalReceivedBy?: string | null;
  technicalReceivedAt?: string | null;
  isUrgent: boolean;
  contractId?: string | null;
  contractNo?: string | null;
  totalNetAmount?: number | null;
  totalTaxAmount?: number | null;
  totalGrossAmount?: number | null;
  currency?: string | null;
  caseStatus: CaseStatus;
  remarks?: string | null;
  cancelReason?: string | null;
  summary?: RepairCaseSummary;
  /** Present on the detail endpoint only. */
  devices?: RepairCaseDevice[];
  version: number;
}

/** POST /repair-case-devices/scan result. */
export interface DeviceScanResult {
  deviceRowId: string;
  lineNo: number;
  serialNumber: string;
  masterFound: boolean;
  productId?: string | null;
  productName?: string | null;
  customerName?: string | null;
  warrantyEnd?: string | null;
  underWarranty?: boolean | null;
  contractNo?: string | null;
  warnings: string[];
}

/** One row of a batch-update response. */
export interface DeviceBatchUpdateResult {
  deviceId: string;
  success: boolean;
  error?: string | null;
}

/** A consumed part on a repair device. Assumption: shape not in SRS excerpt. */
export interface DevicePart {
  id: string;
  name: string;
  partNo?: string | null;
  quantity: number;
  unitPrice?: number | null;
  note?: string | null;
}

/** Timeline entry for a repair device. Assumption: shape not in SRS excerpt. */
export interface DeviceTimelineEntry {
  id: string;
  occurredAt: string;
  action: string;
  description?: string | null;
  actorName?: string | null;
}

// ---------------------------------------------------------------------------
// Quotations
// ---------------------------------------------------------------------------

export interface QuotationItem {
  id: string;
  repairCaseDeviceId?: string | null;
  deviceSerial?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface QuotationVersion {
  id: string;
  versionNo: number;
  quotationType: QuotationType;
  netAmount: number;
  taxAmount: number;
  grossAmount: number;
  status: QuotationStatus;
  issuedAt?: string | null;
  locked: boolean;
  reason?: string | null;
  items: QuotationItem[];
}

export interface Quotation {
  id: string;
  repairCaseId: string;
  repairReceiptNo?: string | null;
  customerName?: string | null;
  quotationNo: string;
  currentVersionNo: number;
  status: QuotationStatus;
  currency?: string | null;
  validUntil?: string | null;
  acceptedAt?: string | null;
  acceptedBy?: string | null;
  currentVersion?: QuotationVersion;
  versions?: QuotationVersion[];
  /** List rows may carry the amount without the full version payload. */
  grossAmount?: number | null;
  version: number;
}

// ---------------------------------------------------------------------------
// Outsourcing
// ---------------------------------------------------------------------------

export interface OutsourcingVendor {
  id: string;
  code: string;
  name: string;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  note?: string | null;
  status: ActiveStatus;
  version?: number;
}

export interface OutsourcingOrder {
  id: string;
  outsourcingNo: string;
  repairCaseDeviceId: string;
  repairCaseId?: string | null;
  repairReceiptNo?: string | null;
  deviceSerial?: string | null;
  vendorId: string;
  vendorName?: string | null;
  vendorContact?: string | null;
  vendorPhone?: string | null;
  vendorAddress?: string | null;
  outsourcingDate?: string | null;
  expectedShipDate?: string | null;
  expectedCompletionDate?: string | null;
  actualCompletionDate?: string | null;
  cost?: number | null;
  logisticsMethod?: string | null;
  trackingNo?: string | null;
  faultDescription?: string | null;
  vendorResult?: string | null;
  note?: string | null;
  status: OutsourcingStatus;
  sentAt?: string | null;
  returnedAt?: string | null;
  isOverdue: boolean;
  version: number;
}

// ---------------------------------------------------------------------------
// Spares & loans
// ---------------------------------------------------------------------------

export interface SpareDevice {
  id: string;
  serialNumber: string;
  productId?: string | null;
  productName?: string | null;
  status: SpareDeviceStatus;
  location?: string | null;
  note?: string | null;
  version: number;
}

/** Spare stock movement. Assumption: shape not in SRS excerpt. */
export interface SpareMovement {
  id: string;
  movementType: string;
  occurredAt: string;
  note?: string | null;
  actorName?: string | null;
}

export interface SpareLoan {
  id: string;
  spareDeviceId: string;
  spareSerialNumber?: string | null;
  repairCaseDeviceId?: string | null;
  repairReceiptNo?: string | null;
  customerName?: string | null;
  loanedAt?: string | null;
  dueDate?: string | null;
  returnedAt?: string | null;
  note?: string | null;
  version?: number;
}

// ---------------------------------------------------------------------------
// Contracts & device master
// ---------------------------------------------------------------------------

export interface Contract {
  id: string;
  contractNo: string;
  customerId: string;
  customerName?: string | null;
  name?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  status: ContractStatus;
  description?: string | null;
  version: number;
}

export interface DeviceMaster {
  id: string;
  serialNumber: string;
  productId?: string | null;
  productName?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  contractId?: string | null;
  contractNo?: string | null;
  warrantyStart?: string | null;
  warrantyEnd?: string | null;
  purchaseDate?: string | null;
  note?: string | null;
  version?: number;
}

/** Device master history entry. Assumption: shape not in SRS excerpt. */
export interface DeviceHistoryEntry {
  id: string;
  occurredAt: string;
  eventType: string;
  description?: string | null;
  repairReceiptNo?: string | null;
}

// ---------------------------------------------------------------------------
// Attachments, notifications, dashboard, system params
// ---------------------------------------------------------------------------

export interface Attachment {
  id: string;
  entityType: string;
  entityId: string;
  documentType?: string | null;
  displayName?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  contentType?: string | null;
  versionNo?: number;
  confidential: boolean;
  watermarkOnDownload: boolean;
  uploadedBy?: string | null;
  uploadedAt?: string | null;
  deleted?: boolean;
}

export interface Notification {
  id: string;
  title: string;
  message?: string | null;
  link?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface DashboardCards {
  repairing: number;
  overdue: number;
  completedThisMonth: number;
  pendingQuotation: number;
  waitingCustomer: number;
  outsourcing: number;
  contractsExpiring: number;
  spareLoansOpen: number;
  completedAwaitingDelivery: number;
}

/** Dashboard to-do item. Assumption: shape not in SRS excerpt. */
export interface DashboardTodoItem {
  type: string;
  title: string;
  count?: number;
  link?: string | null;
}

/** Dashboard KPI payload. Assumption: keyed metrics, shape not in SRS excerpt. */
export type DashboardKpi = Record<string, unknown>;

export interface SystemParam {
  key: string;
  value: string;
  description?: string | null;
  updatedAt?: string | null;
}

export interface AuditLog {
  id: string;
  action: AuditAction | string;
  module?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  actorId?: string | null;
  actorName?: string | null;
  ipAddress?: string | null;
  detail?: string | null;
  createdAt: string;
}
