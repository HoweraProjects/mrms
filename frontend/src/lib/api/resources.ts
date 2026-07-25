import { apiDelete, apiGet, apiGetPaged, apiPost, apiPut } from './client';
import type { ListParams, PageMeta } from './types';
import type {
  AuditLog,
  Customer,
  Department,
  Employee,
  Permission,
  Product,
  Role,
  User,
} from '@/types/models';

/**
 * A typed CRUD client bound to a REST resource path. Reads are strongly typed
 * as `T`; write payloads default to a permissive object so form-shaped bodies
 * (Zod-inferred values, partial updates) pass without casts.
 */
export interface ResourceApi<
  T,
  TCreate = Record<string, unknown>,
  TUpdate = Record<string, unknown>,
> {
  path: string;
  list(params?: ListParams): Promise<{ items: T[]; meta: PageMeta }>;
  get(id: string): Promise<T>;
  create(body: TCreate): Promise<T>;
  update(id: string, body: TUpdate): Promise<T>;
  remove(id: string): Promise<void>;
}

export function createResourceApi<
  T,
  TCreate = Record<string, unknown>,
  TUpdate = Record<string, unknown>,
>(path: string): ResourceApi<T, TCreate, TUpdate> {
  return {
    path,
    list: (params?: ListParams) =>
      apiGetPaged<T>(path, params as Record<string, unknown> | undefined),
    get: (id: string) => apiGet<T>(`${path}/${id}`),
    create: (body: TCreate) => apiPost<T>(path, body),
    update: (id: string, body: TUpdate) => apiPut<T>(`${path}/${id}`, body),
    remove: (id: string) => apiDelete<void>(`${path}/${id}`),
  };
}

export const customersApi = createResourceApi<Customer>('/customers');
export const productsApi = createResourceApi<Product>('/products');
export const departmentsApi = createResourceApi<Department>('/departments');
export const rolesApi = createResourceApi<Role>('/roles');
export const permissionsApi = createResourceApi<Permission>('/permissions');
export const employeesApi = createResourceApi<Employee>('/employees');
export const auditLogsApi = createResourceApi<AuditLog>('/audit-logs');

export const usersApi = {
  ...createResourceApi<User>('/users'),
  /** PUT /users/{id}/roles — replace a user's role assignments. */
  assignRoles: (id: string, roleIds: string[]) =>
    apiPut<User>(`/users/${id}/roles`, { roleIds }),
};
