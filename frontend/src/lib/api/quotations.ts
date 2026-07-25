import { apiGet, apiGetPaged, apiPost, apiPut } from './client';
import type { ListParams } from './types';
import type { Quotation } from '@/types/models';

export interface QuotationListParams extends ListParams {
  status?: string;
  repairCaseId?: string;
}

export interface QuotationItemBody {
  repairCaseDeviceId?: string;
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface QuotationCreateBody {
  repairCaseId: string;
  validUntil?: string;
  items: QuotationItemBody[];
}

/** Draft edit (PUT). */
export interface QuotationUpdateBody {
  validUntil?: string;
  items: QuotationItemBody[];
  version: number;
}

export interface QuotationNewVersionBody {
  /** Request literal per API contract (uppercase, unlike PascalCase enum values). */
  quotationType: 'ADDITIONAL' | 'ADJUSTMENT';
  reason: string;
  items?: QuotationItemBody[];
}

/** Typed client for /quotations (versioned quoting, AC-007/AC-008). */
export const quotationsApi = {
  path: '/quotations',
  list: (params?: QuotationListParams) =>
    apiGetPaged<Quotation>('/quotations', params as Record<string, unknown> | undefined),
  get: (id: string) => apiGet<Quotation>(`/quotations/${id}`),
  create: (body: QuotationCreateBody) => apiPost<Quotation>('/quotations', body),
  update: (id: string, body: QuotationUpdateBody) => apiPut<Quotation>(`/quotations/${id}`, body),
  issue: (id: string, body: { needsCustomerConfirmation: boolean }) =>
    apiPost<Quotation>(`/quotations/${id}/issue`, body),
  sendForConfirmation: (id: string) =>
    apiPost<Quotation>(`/quotations/${id}/send-for-confirmation`),
  accept: (id: string, body: { acceptedBy: string }) =>
    apiPost<Quotation>(`/quotations/${id}/accept`, body),
  reject: (id: string, body: { reason: string; cancelDevices: boolean }) =>
    apiPost<Quotation>(`/quotations/${id}/reject`, body),
  newVersion: (id: string, body: QuotationNewVersionBody) =>
    apiPost<Quotation>(`/quotations/${id}/new-version`, body),
};
