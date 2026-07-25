import { apiGet, apiGetBlob, apiGetPaged, apiPost, apiPut } from './client';
import type { ListParams } from './types';
import type { RepairCase, RepairCaseDevice } from '@/types/models';

export interface RepairCaseListParams extends ListParams {
  status?: string;
  customerId?: string;
  overdue?: boolean;
  urgent?: boolean;
}

export interface RepairCaseCreateBody {
  customerId: string;
  projectNo?: string;
  receivedDate?: string;
  isUrgent: boolean;
  acceptedByEmployeeId?: string;
  contractId?: string;
  remarks?: string;
  deviceCount?: number;
}

export interface RepairCaseUpdateBody {
  customerId?: string;
  projectNo?: string;
  receivedDate?: string;
  isUrgent?: boolean;
  acceptedByEmployeeId?: string;
  contractId?: string;
  remarks?: string;
  version: number;
}

export interface RepairCaseDeliverBody {
  deviceIds?: string[];
  recipient?: string;
  method?: string;
  note?: string;
}

/** Typed client for /repair-cases (SRS §21 case header + workflow). */
export const repairCasesApi = {
  path: '/repair-cases',
  list: (params?: RepairCaseListParams) =>
    apiGetPaged<RepairCase>('/repair-cases', params as Record<string, unknown> | undefined),
  get: (id: string) => apiGet<RepairCase>(`/repair-cases/${id}`),
  create: (body: RepairCaseCreateBody) => apiPost<RepairCase>('/repair-cases', body),
  update: (id: string, body: RepairCaseUpdateBody) =>
    apiPut<RepairCase>(`/repair-cases/${id}`, body),
  submit: (id: string) => apiPost<RepairCase>(`/repair-cases/${id}/submit`),
  technicalReceive: (id: string) => apiPost<RepairCase>(`/repair-cases/${id}/technical-receive`),
  deliver: (id: string, body: RepairCaseDeliverBody) =>
    apiPost<RepairCase>(`/repair-cases/${id}/deliver`, body),
  cancel: (id: string, body: { reason: string }) =>
    apiPost<RepairCase>(`/repair-cases/${id}/cancel`, body),
  /** Append `count` blank device rows to the case. */
  generateDevices: (id: string, count: number) =>
    apiPost<RepairCaseDevice[]>(`/repair-cases/${id}/devices/generate`, { count }),
  /** CSV export of the (filtered) case list. */
  exportCsv: (params?: RepairCaseListParams) =>
    apiGetBlob('/repair-cases/export', params as Record<string, unknown> | undefined),
};
