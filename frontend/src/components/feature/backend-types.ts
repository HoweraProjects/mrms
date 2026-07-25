/**
 * Local DTO extensions for fields the backend returns but the shared
 * `src/types/models.ts` does not declare (shared files must not be edited).
 * Shapes mirror the backend records (camelCase over JSON):
 *  - SpareDto / MovementDto / LoanDto        (Mrms.Application.InventorySpare)
 *  - ContractDto / ContractVersionDto        (Mrms.Application.CustomerContract)
 *  - DeviceMasterDto / DeviceHistoryDto      (Mrms.Application.MasterData.Devices)
 *  - AttachmentDto / AttachmentVersionDto    (Mrms.Application.Attachments)
 *  - NotificationDto                         (Mrms.Application.Notifications)
 *  - TodoDto / KpiDto                        (Mrms.Application.Dashboard)
 */

import type { SpareDeviceStatus, ContractStatus, DeviceRepairStatus } from '@/lib/enums';

// ---------------------------------------------------------------------------
// Spares
// ---------------------------------------------------------------------------

export type SpareSourceType = 'PURCHASED' | 'REPAIRED_RETURN';

export const SPARE_SOURCE_TYPE_LABELS: Record<string, string> = {
  PURCHASED: '採購',
  REPAIRED_RETURN: '維修回收',
};

export interface SpareDeviceRow {
  id: string;
  productId?: string | null;
  productName?: string | null;
  serialNumber: string;
  status: SpareDeviceStatus;
  sourceType: string;
  location?: string | null;
  currentCustomerId?: string | null;
  currentCustomerName?: string | null;
  currentCaseId?: string | null;
  note?: string | null;
  version: number;
}

export interface SpareMovementRow {
  id: string;
  movementType: string;
  statusAfter: SpareDeviceStatus | string;
  repairCaseDeviceId?: string | null;
  customerId?: string | null;
  reason?: string | null;
  occurredAt: string;
}

export const SPARE_MOVEMENT_TYPE_LABELS: Record<string, string> = {
  Inbound: '入庫',
  Loan: '借出',
  Return: '歸還',
  Repair: '維修',
  Outsource: '委外',
  Transfer: '永久移轉',
  Scrap: '報廢',
  Adjust: '盤點調整',
};

export interface SpareLoanRow {
  id: string;
  spareDeviceId: string;
  spareSerial?: string | null;
  repairCaseDeviceId?: string | null;
  deviceSerial?: string | null;
  repairReceiptNo?: string | null;
  loanedAt?: string | null;
  dueDate?: string | null;
  returnedAt?: string | null;
  returnChecked?: boolean;
  note?: string | null;
}

// ---------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------

export interface ContractVersionRow {
  id: string;
  versionNo: number;
  startDate?: string | null;
  endDate?: string | null;
  coverageSummary?: string | null;
  terms?: string | null;
  changeReason?: string | null;
  createdAt: string;
}

export interface ContractDetail {
  id: string;
  contractNo: string;
  customerId: string;
  customerName?: string | null;
  name?: string | null;
  status: ContractStatus;
  startDate?: string | null;
  endDate?: string | null;
  ownerEmployeeId?: string | null;
  currentVersionNo: number;
  note?: string | null;
  versions?: ContractVersionRow[];
  version: number;
}

// ---------------------------------------------------------------------------
// Device master
// ---------------------------------------------------------------------------

export interface DeviceMasterRow {
  id: string;
  productId?: string | null;
  productName?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  serialNumber: string;
  purchasedDate?: string | null;
  warrantyStart?: string | null;
  warrantyEnd?: string | null;
  location?: string | null;
  isActive?: boolean;
  note?: string | null;
  version?: number;
}

export interface DeviceHistoryRow {
  repairCaseDeviceId: string;
  repairCaseId: string;
  repairReceiptNo: string;
  receivedDate?: string | null;
  customerName?: string | null;
  repairStatus: DeviceRepairStatus | string;
  failureCause?: string | null;
  repairResult?: string | null;
  actualCompletionDate?: string | null;
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

export interface AttachmentVersionRow {
  id: string;
  versionNo: number;
  fileName: string;
  contentType?: string | null;
  sizeBytes: number;
  createdAt: string;
}

export interface AttachmentRow {
  id: string;
  entityType: string;
  entityId: string;
  documentType: string;
  displayName: string;
  confidential: boolean;
  watermarkOnDownload: boolean;
  currentVersionNo: number;
  fileName: string;
  contentType?: string | null;
  sizeBytes: number;
  updatedAt: string;
  deleted: boolean;
  versions?: AttachmentVersionRow[];
}

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  GENERAL: '一般',
  REPORT: '報告',
  PHOTO: '照片',
  SIGNED_RECEIPT: '簽收單',
};

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

export interface NotificationRow {
  id: string;
  eventType: string;
  channel: string;
  subject: string;
  content: string;
  status: string;
  sentAt?: string | null;
  readAt?: string | null;
  linkEntityType?: string | null;
  linkEntityId?: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export interface DashboardTodo {
  myDevices: number;
  dueWithin3Days: number;
  overdue: number;
  missingRepairResult: number;
  quotesWaitingCustomer: number;
  outsourcingAwaitingReturn: number;
  spareLoansOverdue: number;
  contractsExpiring: number;
}

export interface DashboardKpiData {
  completedCount: number;
  avgRepairDays: number;
  avgRepairHours: number;
  /** 0..1 fraction (backend rounds to 4 decimals). */
  overdueRate: number;
  outsourcingCount: number;
  outsourcingCost: number;
  quotationTotal: number;
  replacementCount: number;
  byEmployee: { employeeId: string; employeeName: string; completedCount: number }[];
}

// ---------------------------------------------------------------------------
// Small date helpers shared by the new pages
// ---------------------------------------------------------------------------

/** True when the date is strictly before today (local). */
export function isPastDate(value: string | null | undefined): boolean {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d.getTime() < today.getTime();
}

/** True when the date falls within the next `days` days (inclusive), not past. */
export function isWithinDays(value: string | null | undefined, days: number): boolean {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const limit = new Date(today);
  limit.setDate(limit.getDate() + days);
  return d.getTime() >= today.getTime() && d.getTime() <= limit.getTime();
}
