import { apiGet } from './client';
import type { DashboardCards, DashboardKpi, DashboardTodoItem } from '@/types/models';

export const dashboardApi = {
  path: '/dashboard',
  cards: () => apiGet<DashboardCards>('/dashboard/cards'),
  todo: () => apiGet<DashboardTodoItem[]>('/dashboard/todo'),
  kpi: (from?: string, to?: string) => apiGet<DashboardKpi>('/dashboard/kpi', { from, to }),
};
