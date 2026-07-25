import { apiGet, apiGetPaged, apiPost, apiPut } from './client';
import type { ListParams } from './types';
import type { OutsourcingOrder, OutsourcingVendor } from '@/types/models';

// ---- Vendors (master data) ----

export interface VendorBody {
  code?: string;
  name?: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  note?: string;
  status?: string;
  version?: number;
}

export const outsourcingVendorsApi = {
  path: '/outsourcing-vendors',
  list: (params?: ListParams) =>
    apiGetPaged<OutsourcingVendor>('/outsourcing-vendors', params as Record<string, unknown> | undefined),
  create: (body: VendorBody) => apiPost<OutsourcingVendor>('/outsourcing-vendors', body),
  update: (id: string, body: VendorBody) =>
    apiPut<OutsourcingVendor>(`/outsourcing-vendors/${id}`, body),
};

// ---- Orders ----

export interface OutsourcingOrderListParams extends ListParams {
  status?: string;
  vendorId?: string;
  repairCaseId?: string;
  overdue?: boolean;
}

export interface OutsourcingOrderUpdateBody {
  outsourcingDate?: string;
  expectedShipDate?: string;
  expectedCompletionDate?: string;
  cost?: number;
  logisticsMethod?: string;
  trackingNo?: string;
  faultDescription?: string;
  note?: string;
  version: number;
}

export interface OutsourcingReceiveBody {
  actualCompletionDate?: string;
  cost?: number;
  vendorResult?: string;
  /** "回件即驗收完成" — mark the device completed on receipt. */
  acceptAsCompleted: boolean;
}

export const outsourcingOrdersApi = {
  path: '/outsourcing-orders',
  list: (params?: OutsourcingOrderListParams) =>
    apiGetPaged<OutsourcingOrder>('/outsourcing-orders', params as Record<string, unknown> | undefined),
  get: (id: string) => apiGet<OutsourcingOrder>(`/outsourcing-orders/${id}`),
  create: (body: Record<string, unknown>) => apiPost<OutsourcingOrder>('/outsourcing-orders', body),
  update: (id: string, body: OutsourcingOrderUpdateBody) =>
    apiPut<OutsourcingOrder>(`/outsourcing-orders/${id}`, body),
  send: (id: string) => apiPost<OutsourcingOrder>(`/outsourcing-orders/${id}/send`),
  receive: (id: string, body: OutsourcingReceiveBody) =>
    apiPost<OutsourcingOrder>(`/outsourcing-orders/${id}/receive`, body),
  /** Progress update. Assumption: body carries the next status. */
  progress: (id: string, body: { status: string; note?: string }) =>
    apiPost<OutsourcingOrder>(`/outsourcing-orders/${id}/progress`, body),
  cancel: (id: string, body: { reason: string }) =>
    apiPost<OutsourcingOrder>(`/outsourcing-orders/${id}/cancel`, body),
};
