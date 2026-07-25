import type { ListParams } from '@/lib/api/types';

/** Centralised TanStack Query key factory. */
export const queryKeys = {
  me: ['auth', 'me'] as const,
  list: (resource: string, params: ListParams) =>
    [resource, 'list', params] as const,
  detail: (resource: string, id: string) =>
    [resource, 'detail', id] as const,
};
