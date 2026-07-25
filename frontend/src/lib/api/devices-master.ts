import { apiDelete, apiGet, apiGetPaged, apiPost, apiPut } from './client';
import type { ListParams } from './types';
import type { DeviceHistoryEntry, DeviceMaster } from '@/types/models';

export interface DeviceMasterListParams extends ListParams {
  customerId?: string;
}

export interface DeviceMasterBody {
  serialNumber?: string;
  productId?: string;
  customerId?: string;
  contractId?: string;
  warrantyStart?: string;
  warrantyEnd?: string;
  purchaseDate?: string;
  note?: string;
  version?: number;
}

/** Device master data (/devices). */
export const devicesMasterApi = {
  path: '/devices',
  list: (params?: DeviceMasterListParams) =>
    apiGetPaged<DeviceMaster>('/devices', params as Record<string, unknown> | undefined),
  get: (id: string) => apiGet<DeviceMaster>(`/devices/${id}`),
  create: (body: DeviceMasterBody) => apiPost<DeviceMaster>('/devices', body),
  update: (id: string, body: DeviceMasterBody) => apiPut<DeviceMaster>(`/devices/${id}`, body),
  remove: (id: string) => apiDelete<void>(`/devices/${id}`),
  history: (id: string) => apiGet<DeviceHistoryEntry[]>(`/devices/${id}/history`),
};
