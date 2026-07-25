import { apiGet, apiPost } from './client';
import type { Notification } from '@/types/models';

export const notificationsApi = {
  path: '/notifications',
  list: (unreadOnly?: boolean) =>
    apiGet<Notification[]>('/notifications', unreadOnly !== undefined ? { unreadOnly } : undefined),
  unreadCount: () => apiGet<{ count: number }>('/notifications/unread-count'),
  markRead: (id: string) => apiPost<void>(`/notifications/${id}/read`),
  markAllRead: () => apiPost<void>('/notifications/read-all'),
};
