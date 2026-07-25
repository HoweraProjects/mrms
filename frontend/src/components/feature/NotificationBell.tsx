'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { notificationsApi } from '@/lib/api/notifications';
import { feedbackApiError } from '@/lib/feedback';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { NotificationRow } from './backend-types';

const UNREAD_COUNT_KEY = ['notifications', 'unread-count'] as const;
const LIST_KEY = ['notifications', 'inbox'] as const;

/** Map a notification link target to an app route (unknown → null). */
function linkFor(n: NotificationRow): string | null {
  if (!n.linkEntityType) return null;
  switch (n.linkEntityType) {
    case 'RepairCaseDevice':
      return '/repair-devices';
    case 'Quotation':
      return n.linkEntityId ? `/quotations/${n.linkEntityId}` : '/quotations';
    case 'Contract':
      return n.linkEntityId ? `/contracts/${n.linkEntityId}` : '/contracts';
    case 'RepairCase':
      return n.linkEntityId ? `/repair-cases/${n.linkEntityId}` : '/repair-cases';
    default:
      return null;
  }
}

/**
 * Topbar notification bell: unread badge (polled every 60s) + latest-10
 * dropdown with mark-read / mark-all-read and link navigation (SRS §17).
 */
export function NotificationBell() {
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data: unread } = useQuery({
    queryKey: UNREAD_COUNT_KEY,
    queryFn: () => notificationsApi.unreadCount(),
    refetchInterval: 60_000,
  });

  const { data: items, isLoading } = useQuery({
    queryKey: LIST_KEY,
    queryFn: async () => {
      // Backend returns a paged envelope: data.items carries the rows.
      const raw = (await notificationsApi.list()) as unknown;
      const rows = Array.isArray(raw)
        ? raw
        : ((raw as { items?: unknown[] })?.items ?? []);
      return rows as NotificationRow[];
    },
    enabled: open,
  });

  function invalidate() {
    qc.invalidateQueries({ queryKey: ['notifications'] });
  }

  const markRead = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: invalidate,
    onError: feedbackApiError,
  });

  const markAllRead = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: invalidate,
    onError: feedbackApiError,
  });

  const count = unread?.count ?? 0;
  const latest = (items ?? []).slice(0, 10);

  async function onClickItem(n: NotificationRow) {
    if (!n.readAt) {
      await markRead.mutateAsync(n.id).catch(() => undefined);
    }
    const target = linkFor(n);
    if (target) router.push(target);
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="通知">
          <Bell className="h-5 w-5" />
          {count > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground">
              {count > 99 ? '99+' : count}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-96 max-w-[90vw]">
        <DropdownMenuLabel className="flex items-center justify-between">
          <span>通知</span>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            disabled={markAllRead.isPending || count === 0}
            onClick={(e) => {
              e.preventDefault();
              markAllRead.mutate();
            }}
          >
            <CheckCheck className="h-3.5 w-3.5" />
            全部標為已讀
          </Button>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {isLoading ? (
          <p className="px-3 py-4 text-center text-sm text-muted-foreground">載入中…</p>
        ) : latest.length === 0 ? (
          <p className="px-3 py-4 text-center text-sm text-muted-foreground">目前沒有通知</p>
        ) : (
          latest.map((n) => (
            <DropdownMenuItem
              key={n.id}
              className="flex cursor-pointer items-start gap-2 py-2"
              onSelect={() => void onClickItem(n)}
            >
              <span
                className={cn(
                  'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                  n.readAt ? 'bg-transparent' : 'bg-destructive',
                )}
                aria-hidden
              />
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className={cn('block truncate text-sm', !n.readAt && 'font-semibold')}>
                  {n.subject}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{n.content}</span>
                <span className="block text-xs text-muted-foreground">
                  {formatDateTime(n.createdAt)}
                </span>
              </span>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
