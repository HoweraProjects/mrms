import { apiGet, apiGetPaged, apiPost, apiPut } from './client';
import type { ListParams } from './types';
import type { Contract } from '@/types/models';

export interface ContractListParams extends ListParams {
  customerId?: string;
  status?: string;
  expiringSoon?: boolean;
}

export interface ContractBody {
  contractNo?: string;
  customerId?: string;
  name?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  version?: number;
}

export const contractsApi = {
  path: '/contracts',
  list: (params?: ContractListParams) =>
    apiGetPaged<Contract>('/contracts', params as Record<string, unknown> | undefined),
  get: (id: string) => apiGet<Contract>(`/contracts/${id}`),
  create: (body: ContractBody) => apiPost<Contract>('/contracts', body),
  update: (id: string, body: ContractBody) => apiPut<Contract>(`/contracts/${id}`, body),
};
