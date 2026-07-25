/** Backend response envelope contract (see SRS API section). */

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: PageMeta;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}

export interface ApiError {
  success: false;
  error: ApiErrorBody;
}

export type ApiEnvelope<T> = ApiSuccess<T> | ApiError;

/** A page of results plus its metadata. */
export interface Paged<T> {
  items: T[];
  meta: PageMeta;
}

/** Standard list query parameters. */
export interface ListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  [key: string]: string | number | boolean | undefined;
}

/** Normalised error thrown by the API client so UI can render field errors. */
export class ApiRequestError extends Error {
  code: string;
  details: ApiErrorDetail[];
  status?: number;

  constructor(code: string, message: string, details: ApiErrorDetail[] = [], status?: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.details = details;
    this.status = status;
  }
}
