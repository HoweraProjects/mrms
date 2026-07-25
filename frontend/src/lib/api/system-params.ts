import { apiGet, apiPut } from './client';
import type { SystemParam } from '@/types/models';

export const systemParamsApi = {
  path: '/system-params',
  list: () => apiGet<SystemParam[]>('/system-params'),
  update: (key: string, value: string) =>
    apiPut<SystemParam>(`/system-params/${encodeURIComponent(key)}`, { value }),
};
