import { apiGet, apiGetPaged, apiPost, apiPut } from './client';
import type { ListParams } from './types';
import type { SpareDeviceStatus } from '@/lib/enums';
import type { SpareDevice, SpareLoan, SpareMovement } from '@/types/models';

export interface SpareDeviceBody {
  serialNumber?: string;
  productId?: string;
  location?: string;
  note?: string;
  version?: number;
}

export const spareDevicesApi = {
  path: '/spare-devices',
  list: (params?: ListParams) =>
    apiGetPaged<SpareDevice>('/spare-devices', params as Record<string, unknown> | undefined),
  create: (body: SpareDeviceBody) => apiPost<SpareDevice>('/spare-devices', body),
  update: (id: string, body: SpareDeviceBody) => apiPut<SpareDevice>(`/spare-devices/${id}`, body),
  /** Manual status adjustment (e.g. 報廢 / 移轉). */
  adjust: (id: string, body: { status: SpareDeviceStatus; reason: string }) =>
    apiPost<SpareDevice>(`/spare-devices/${id}/adjust`, body),
  movements: (id: string) => apiGet<SpareMovement[]>(`/spare-devices/${id}/movements`),
};

export interface SpareLoanListParams extends ListParams {
  openOnly?: boolean;
}

export const spareLoansApi = {
  path: '/spare-loans',
  list: (params?: SpareLoanListParams) =>
    apiGetPaged<SpareLoan>('/spare-loans', params as Record<string, unknown> | undefined),
  return: (id: string, body: { checked: boolean; note?: string }) =>
    apiPost<SpareLoan>(`/spare-loans/${id}/return`, body),
};
