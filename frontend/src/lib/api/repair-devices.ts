import { apiDelete, apiGet, apiGetPaged, apiPost, apiPut } from './client';
import type { ListParams } from './types';
import type { DeviceRepairStatus, RepairMethod } from '@/lib/enums';
import type {
  DeviceBatchUpdateResult,
  DevicePart,
  DeviceScanResult,
  DeviceTimelineEntry,
  RepairCaseDevice,
} from '@/types/models';

const BASE = '/repair-case-devices';

export interface RepairDeviceListParams extends ListParams {
  status?: string;
  repairEmployeeId?: string;
  customerId?: string;
  overdue?: boolean;
}

export interface RepairDeviceUpdateBody {
  serialNumber?: string;
  productId?: string;
  estimatedCompletionDate?: string;
  repairEmployeeId?: string;
  repairMethod?: RepairMethod;
  failureCause?: string;
  repairAction?: string;
  repairResult?: string;
  testResult?: string;
  note?: string;
  version: number;
}

/** Field names accepted in `applyFields` of a batch update (SRS §21.4). */
export type DeviceBatchField =
  | 'productId'
  | 'estimatedCompletionDate'
  | 'repairEmployeeId'
  | 'repairStatus'
  | 'repairMethod'
  | 'failureCause'
  | 'repairAction'
  | 'repairResult'
  | 'testResult'
  | 'note';

export interface DeviceBatchUpdateBody {
  deviceIds: string[];
  applyFields: DeviceBatchField[];
  productId?: string;
  estimatedCompletionDate?: string;
  repairEmployeeId?: string;
  repairStatus?: DeviceRepairStatus;
  repairMethod?: RepairMethod;
  failureCause?: string;
  repairAction?: string;
  repairResult?: string;
  testResult?: string;
  note?: string;
}

export interface DeviceCompleteBody {
  actualCompletionDate: string;
  repairEmployeeId: string;
  failureCause: string;
  repairAction: string;
  repairResult: string;
  testResult: string;
  repairHours?: number;
}

export interface DeviceOutsourceBody {
  vendorId: string;
  outsourcingDate?: string;
  expectedShipDate?: string;
  expectedCompletionDate?: string;
  cost?: number;
  logisticsMethod?: string;
  trackingNo?: string;
  faultDescription?: string;
  note?: string;
  sendImmediately: boolean;
}

export interface DevicePartCreateBody {
  name: string;
  partNo?: string;
  quantity: number;
  unitPrice?: number;
  note?: string;
}

/** Typed client for /repair-case-devices (SRS §21 device rows + actions). */
export const repairDevicesApi = {
  path: BASE,
  list: (params?: RepairDeviceListParams) =>
    apiGetPaged<RepairCaseDevice>(BASE, params as Record<string, unknown> | undefined),
  get: (id: string) => apiGet<RepairCaseDevice>(`${BASE}/${id}`),
  update: (id: string, body: RepairDeviceUpdateBody) =>
    apiPut<RepairCaseDevice>(`${BASE}/${id}`, body),
  /** Barcode scan intake (SRS §21.5). */
  scan: (body: { repairCaseId: string; serialNumber: string }) =>
    apiPost<DeviceScanResult>(`${BASE}/scan`, body),
  batchUpdate: (body: DeviceBatchUpdateBody) =>
    apiPost<{ results: DeviceBatchUpdateResult[] }>(`${BASE}/batch-update`, body),
  startRepair: (id: string) => apiPost<RepairCaseDevice>(`${BASE}/${id}/start-repair`),
  complete: (id: string, body: DeviceCompleteBody) =>
    apiPost<RepairCaseDevice>(`${BASE}/${id}/complete`, body),
  cancel: (id: string, body: { reason: string }) =>
    apiPost<RepairCaseDevice>(`${BASE}/${id}/cancel`, body),
  outsource: (id: string, body: DeviceOutsourceBody) =>
    apiPost<RepairCaseDevice>(`${BASE}/${id}/outsource`, body),
  replace: (id: string, body: { replacementSerialNumber: string; reason?: string }) =>
    apiPost<RepairCaseDevice>(`${BASE}/${id}/replace`, body),
  loanSpare: (id: string, body: { spareSerialNumber: string; dueDate?: string; note?: string }) =>
    apiPost<RepairCaseDevice>(`${BASE}/${id}/loan-spare`, body),
  listParts: (id: string) => apiGet<DevicePart[]>(`${BASE}/${id}/parts`),
  addPart: (id: string, body: DevicePartCreateBody) =>
    apiPost<DevicePart>(`${BASE}/${id}/parts`, body),
  removePart: (id: string, partId: string) => apiDelete<void>(`${BASE}/${id}/parts/${partId}`),
  timeline: (id: string) => apiGet<DeviceTimelineEntry[]>(`${BASE}/${id}/timeline`),
};
