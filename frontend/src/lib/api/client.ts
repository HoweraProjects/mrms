import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';

import { API_BASE_URL } from '@/lib/config';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  notifySessionEnded,
  setTokens,
} from '@/lib/auth/token-store';
import {
  ApiRequestError,
  type ApiEnvelope,
  type PageMeta,
} from './types';

/** Axios instance used everywhere except the refresh call itself. */
export const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30_000,
});

/** Bare instance for token refresh — no interceptors, so no recursion. */
const refreshClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30_000,
});

// ---- Request interceptor: attach bearer token ----
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) {
    const headers = AxiosHeaders.from(config.headers);
    headers.set('Authorization', `Bearer ${token}`);
    config.headers = headers;
  }
  return config;
});

// ---- Single-flight refresh coordination ----
let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) throw new Error('No refresh token');

  const res = await refreshClient.post<ApiEnvelope<{
    accessToken: string;
    refreshToken: string;
    expiresAt: string;
  }>>('/auth/refresh', { refreshToken });

  const body = res.data;
  if (!body.success) throw new Error(body.error.message);
  setTokens(body.data);
  return body.data.accessToken;
}

interface RetriableConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

// ---- Response interceptor: 401 → single refresh → retry ----
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as RetriableConfig | undefined;
    const status = error.response?.status;
    const url = original?.url ?? '';

    const isAuthEndpoint = url.includes('/auth/login') || url.includes('/auth/refresh');

    if (status === 401 && original && !original._retry && !isAuthEndpoint && getRefreshToken()) {
      original._retry = true;
      try {
        refreshPromise = refreshPromise ?? refreshAccessToken();
        const newToken = await refreshPromise;
        refreshPromise = null;

        const headers = AxiosHeaders.from(original.headers);
        headers.set('Authorization', `Bearer ${newToken}`);
        original.headers = headers;
        return api(original);
      } catch (refreshErr) {
        refreshPromise = null;
        clearTokens();
        notifySessionEnded();
        return Promise.reject(refreshErr);
      }
    }

    return Promise.reject(error);
  },
);

/** Convert any thrown value into a normalised ApiRequestError. */
export function toApiError(error: unknown): ApiRequestError {
  if (error instanceof ApiRequestError) return error;
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    const body = error.response?.data as ApiEnvelope<unknown> | undefined;
    if (body && body.success === false) {
      return new ApiRequestError(body.error.code, body.error.message, body.error.details ?? [], status);
    }
    return new ApiRequestError('NETWORK_ERROR', error.message || '網路連線發生錯誤', [], status);
  }
  if (error instanceof Error) {
    return new ApiRequestError('UNKNOWN', error.message);
  }
  return new ApiRequestError('UNKNOWN', '發生未知錯誤');
}

/** Unwrap a success envelope or throw a normalised error. */
function unwrap<T>(response: AxiosResponse<ApiEnvelope<T>>): { data: T; meta?: PageMeta } {
  const body = response.data;
  if (!body.success) {
    throw new ApiRequestError(body.error.code, body.error.message, body.error.details ?? [], response.status);
  }
  return { data: body.data, meta: body.meta };
}

/** GET returning only `data`. */
export async function apiGet<T>(
  url: string,
  params?: Record<string, unknown>,
): Promise<T> {
  try {
    const res = await api.get<ApiEnvelope<T>>(url, { params });
    return unwrap(res).data;
  } catch (err) {
    throw toApiError(err);
  }
}

/** GET a list, returning items + page meta.
 * The backend wraps paged lists as `data: { items, page, pageSize, total, totalPages }` (plus a
 * mirrored `meta`), while a few endpoints (roles, permissions, system-params) return `data` as a
 * plain array — both shapes are handled here. */
export async function apiGetPaged<T>(
  url: string,
  params?: Record<string, unknown>,
): Promise<{ items: T[]; meta: PageMeta }> {
  try {
    const res = await api.get<ApiEnvelope<unknown>>(url, { params });
    const { data, meta } = unwrap(res);

    const items: T[] = Array.isArray(data)
      ? (data as T[])
      : ((data as { items?: T[] } | null)?.items ?? []);

    const paged = !Array.isArray(data) && data && typeof data === 'object'
      ? (data as Partial<PageMeta>)
      : undefined;

    return {
      items,
      meta: meta ?? {
        page: paged?.page ?? 1,
        pageSize: paged?.pageSize ?? items.length,
        total: paged?.total ?? items.length,
        totalPages: paged?.totalPages ?? 1,
      },
    };
  } catch (err) {
    throw toApiError(err);
  }
}

export async function apiPost<T>(url: string, body?: unknown): Promise<T> {
  try {
    const res = await api.post<ApiEnvelope<T>>(url, body);
    return unwrap(res).data;
  } catch (err) {
    throw toApiError(err);
  }
}

export async function apiPut<T>(url: string, body?: unknown): Promise<T> {
  try {
    const res = await api.put<ApiEnvelope<T>>(url, body);
    return unwrap(res).data;
  } catch (err) {
    throw toApiError(err);
  }
}

export async function apiDelete<T = void>(url: string): Promise<T> {
  try {
    const res = await api.delete<ApiEnvelope<T>>(url);
    return unwrap(res).data;
  } catch (err) {
    throw toApiError(err);
  }
}

/**
 * GET a binary response (CSV export, attachment download).
 * Error responses still arrive as JSON envelopes — decode and normalise them.
 */
export async function apiGetBlob(
  url: string,
  params?: Record<string, unknown>,
): Promise<Blob> {
  try {
    const res = await api.get<Blob>(url, { params, responseType: 'blob' });
    return res.data;
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
      try {
        const text = await (err.response.data as Blob).text();
        const body = JSON.parse(text) as ApiEnvelope<unknown>;
        if (body && body.success === false) {
          throw new ApiRequestError(
            body.error.code,
            body.error.message,
            body.error.details ?? [],
            err.response.status,
          );
        }
      } catch (parsed) {
        if (parsed instanceof ApiRequestError) throw parsed;
        // fall through to generic normalisation
      }
    }
    throw toApiError(err);
  }
}

/** POST multipart/form-data (attachment upload). */
export async function apiPostForm<T>(url: string, form: FormData): Promise<T> {
  try {
    const res = await api.post<ApiEnvelope<T>>(url, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return unwrap(res).data;
  } catch (err) {
    throw toApiError(err);
  }
}
