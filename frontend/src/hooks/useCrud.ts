'use client';

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import type { ListParams } from '@/lib/api/types';
import type { ResourceApi } from '@/lib/api/resources';
import { queryKeys } from '@/lib/query-keys';

/** List query for a resource with server-side pagination + search. */
export function useResourceList<T>(
  resource: string,
  apiClient: Pick<ResourceApi<T>, 'list'>,
  params: ListParams,
) {
  return useQuery({
    queryKey: queryKeys.list(resource, params),
    queryFn: () => apiClient.list(params),
    placeholderData: keepPreviousData,
  });
}

/** Single-entity query. */
export function useResourceDetail<T>(
  resource: string,
  apiClient: Pick<ResourceApi<T>, 'get'>,
  id: string | null,
) {
  return useQuery({
    queryKey: queryKeys.detail(resource, id ?? ''),
    queryFn: () => apiClient.get(id as string),
    enabled: Boolean(id),
  });
}

/** Create/update/delete mutations that invalidate the resource's lists. */
export function useResourceMutations<T, TCreate = Partial<T>, TUpdate = Partial<T>>(
  resource: string,
  apiClient: ResourceApi<T, TCreate, TUpdate>,
) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: [resource] });

  const create = useMutation({
    mutationFn: (body: TCreate) => apiClient.create(body),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: TUpdate }) => apiClient.update(id, body),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) => apiClient.remove(id),
    onSuccess: invalidate,
  });

  return { create, update, remove };
}
