import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';

import { ApiRequestError } from '@/lib/api/types';

/**
 * Map a backend validation error (envelope `error.details[]`) onto RHF fields.
 * Falls back to setting a form-level `root` error for non-field messages.
 */
export function applyServerErrors<T extends FieldValues>(
  form: UseFormReturn<T>,
  error: unknown,
): void {
  if (!(error instanceof ApiRequestError)) {
    form.setError('root', { message: '發生未預期的錯誤，請稍後再試' });
    return;
  }

  if (error.details.length > 0) {
    for (const detail of error.details) {
      form.setError(detail.field as Path<T>, { message: detail.message });
    }
    return;
  }

  form.setError('root', { message: error.message });
}
