'use client';

/**
 * Lightweight app-wide feedback (toast) utility.
 * Pages call `feedback.success/error/info(...)`; the <Toaster/> mounted in
 * Providers subscribes and renders the stack. `feedbackApiError` normalises
 * API failures (incl. 409 CONCURRENCY_CONFLICT) into a user-facing message.
 */

import { toApiError } from '@/lib/api/client';

export type FeedbackKind = 'success' | 'error' | 'info';

export interface FeedbackMessage {
  id: number;
  kind: FeedbackKind;
  text: string;
  /** Auto-dismiss delay in ms. */
  duration: number;
}

type Listener = (message: FeedbackMessage) => void;

let nextId = 1;
const listeners = new Set<Listener>();

function emit(kind: FeedbackKind, text: string, duration = 4000) {
  const message: FeedbackMessage = { id: nextId++, kind, text, duration };
  listeners.forEach((listener) => listener(message));
}

export const feedback = {
  success: (text: string) => emit('success', text),
  error: (text: string) => emit('error', text, 6000),
  info: (text: string) => emit('info', text),
};

/** Subscribe to feedback messages; returns an unsubscribe function. */
export function subscribeFeedback(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Surface an API error as a toast. 409 / CONCURRENCY_CONFLICT gets the
 * standard optimistic-lock message (SRS: version conflict handling).
 */
export function feedbackApiError(error: unknown): void {
  const err = toApiError(error);
  if (err.code === 'CONCURRENCY_CONFLICT' || err.status === 409) {
    feedback.error('資料已被其他使用者更新（版本衝突），請重新整理後再試。');
    return;
  }
  feedback.error(err.message || '操作失敗，請稍後再試。');
}
