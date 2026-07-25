'use client';

import { useMemo, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { RequirePermission } from '@/components/common/RequirePermission';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { auditLogsApi } from '@/lib/api/resources';
import { AUDIT_ACTION_LABELS, labelOf } from '@/lib/enums';
import { formatDateTime } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import type { AuditLog } from '@/types/models';
import type { ListParams } from '@/lib/api/types';

const ACTION_OPTIONS = Object.keys(AUDIT_ACTION_LABELS) as (keyof typeof AUDIT_ACTION_LABELS)[];

export default function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearchRaw] = useState('');
  const [action, setAction] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const setSearch = (value: string) => {
    setSearchRaw(value);
    setPage(1);
  };

  const params: ListParams = useMemo(
    () => ({
      page,
      pageSize: 20,
      search: search || undefined,
      action: action || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    }),
    [page, search, action, dateFrom, dateTo],
  );

  const query = useQuery({
    queryKey: ['audit-logs', 'list', params],
    queryFn: () => auditLogsApi.list(params),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<AuditLog>[]>(
    () => [
      {
        accessorKey: 'createdAt',
        header: '時間',
        cell: ({ row }) => formatDateTime(row.original.createdAt),
      },
      {
        accessorKey: 'action',
        header: '動作',
        cell: ({ row }) => (
          <Badge variant="secondary">{labelOf(AUDIT_ACTION_LABELS, row.original.action)}</Badge>
        ),
      },
      { accessorKey: 'module', header: '模組', cell: ({ row }) => row.original.module || '—' },
      {
        accessorKey: 'entityType',
        header: '對象',
        cell: ({ row }) =>
          row.original.entityType
            ? `${row.original.entityType}${row.original.entityId ? ` #${row.original.entityId}` : ''}`
            : '—',
      },
      {
        accessorKey: 'actorName',
        header: '操作人員',
        cell: ({ row }) => row.original.actorName || row.original.actorId || '—',
      },
      { accessorKey: 'ipAddress', header: 'IP', cell: ({ row }) => row.original.ipAddress || '—' },
      { accessorKey: 'detail', header: '說明', cell: ({ row }) => row.original.detail || '—' },
    ],
    [],
  );

  function resetFilters() {
    setSearchRaw('');
    setAction('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  return (
    <RequirePermission code={PERM.AuditLogView}>
      <PageHeader title="稽核紀錄" description="系統操作稽核軌跡" />

      <div className="grid grid-cols-1 gap-3 rounded-md border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="filter-action">動作</Label>
          <Select
            id="filter-action"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="">全部</option>
            {ACTION_OPTIONS.map((a) => (
              <option key={a} value={a}>
                {AUDIT_ACTION_LABELS[a]}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-from">起始日期</Label>
          <Input
            id="filter-from"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-to">結束日期</Label>
          <Input
            id="filter-to"
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="flex items-end">
          <Button variant="outline" onClick={resetFilters} className="w-full">
            清除篩選
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={query.data?.items ?? []}
        meta={query.data?.meta}
        loading={query.isFetching}
        page={page}
        onPageChange={setPage}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="搜尋操作人員 / 對象…"
      />
    </RequirePermission>
  );
}
