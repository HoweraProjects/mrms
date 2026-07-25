import { apiDelete, apiGet, apiGetBlob, apiPost, apiPostForm, apiPut } from './client';
import type { Attachment } from '@/types/models';

export interface AttachmentUploadBody {
  entityType: string;
  entityId: string;
  documentType: string;
  displayName?: string;
  confidential: boolean;
  watermarkOnDownload: boolean;
  file: File;
}

function toFormData(fields: Record<string, string | boolean | File | undefined>): FormData {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (value instanceof File) form.append(key, value);
    else form.append(key, String(value));
  }
  return form;
}

export const attachmentsApi = {
  path: '/attachments',
  list: (entityType: string, entityId: string) =>
    apiGet<Attachment[]>('/attachments', { entityType, entityId }),
  upload: (body: AttachmentUploadBody) =>
    apiPostForm<Attachment>(
      '/attachments',
      toFormData({
        entityType: body.entityType,
        entityId: body.entityId,
        documentType: body.documentType,
        displayName: body.displayName,
        confidential: body.confidential,
        watermarkOnDownload: body.watermarkOnDownload,
        file: body.file,
      }),
    ),
  /** Upload a new version of an existing attachment. */
  uploadVersion: (id: string, entityType: string, file: File) =>
    apiPostForm<Attachment>(`/attachments/${id}/versions`, toFormData({ entityType, file })),
  download: (id: string, entityType: string) =>
    apiGetBlob(`/attachments/${id}/download`, { entityType }),
  updateFlags: (
    id: string,
    body: { entityType: string; confidential?: boolean; watermarkOnDownload?: boolean },
  ) => apiPut<Attachment>(`/attachments/${id}/flags`, body),
  remove: (id: string, entityType: string) =>
    apiDelete<void>(`/attachments/${id}?entityType=${encodeURIComponent(entityType)}`),
  restore: (id: string, entityType: string) =>
    apiPost<Attachment>(`/attachments/${id}/restore?entityType=${encodeURIComponent(entityType)}`),
};
