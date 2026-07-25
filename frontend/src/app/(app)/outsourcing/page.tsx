'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { RequirePermission } from '@/components/common/RequirePermission';
import { EnumBadge, OverdueTag } from '@/components/common/StatusBadge';
import { Select } from '@/components/ui/select';
import { useListState } from '@/hooks/useListState';
import { outsourcingOrdersApi, type OutsourcingOrderListParams } from '@/lib/api/outsourcing';
import { queryKeys } from '@/lib/query-keys';
import { formatDate, formatMoney } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import {
  OUTSOURCING_STATUS_LABELS,
  OUTSOURCING_STATUS_TONES,
  type OutsourcingStatus,
} from '@/lib/enums';
import type { OutsourcingOrder } from '@/types/models';

export default function OutsourcingPage() {
  const router = useRouter();
  const { page, setPage, search, setSearch, params } = useListState();
  const [status, setStatus] = useState('');
  const [overdue, setOverdue] = useState('');

  const listParams: OutsourcingOrderListParams = useMemo(
    () => ({
      ...params,
      status: status || undefined,
      overdue: overdue ? overdue === 'true' : undefined,
    }),
    [params, status, overdue],
  );

  const { data, isFetching } = useQuery({
    queryKey: queryKeys.list('outsourcing-orders', listParams),
    queryFn: () => outsourcingOrdersApi.list(listParams),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<OutsourcingOrder>[]>(
    () => [
      {
        accessorKey: 'outsourcingNo',
        header: '委外單號',
        cell: ({ row }) => <span className="font-medium text-primary">{row.original.outsourcingNo}</span>,
      },
      { accessorKey: 'repairReceiptNo', header: '送修單號', cell: ({ row }) => row.original.repairReceiptNo || '—' },
      { accessorKey: 'deviceSerial', header: '設備序號', cell: ({ row }) => row.original.deviceSerial || '—' },
      { accessorKey: 'vendorName', header: '委外廠商', cell: ({ row }) => row.original.vendorName || '—' },
      {
        accessorKey: 'outsourcingDate',
        header: '委外日期',
        cell: ({ row }) => formatDate(row.original.outsourcingDate),
      },
      {
        accessorKey: 'expectedCompletionDate',
        header: '預計完修',
        cell: ({ row }) => formatDate(row.original.expectedCompletionDate),
      },
      {
        accessorKey: 'status',
        header: '狀態',
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1">
            <EnumBadge
              value={row.original.status}
              labels={OUTSOURCING_STATUS_LABELS}
              tones={OUTSOURCING_STATUS_TONES}
            />
            <OverdueTag show={row.original.isOverdue} />
          </div>
        ),
      },
      { accessorKey: 'cost', header: '費用', cell: ({ row }) => formatMoney(row.original.cost) },
    ],
    [],
  );

  return (
    <RequirePermission code={PERM.OutsourcingView}>
      <PageHeader title="委外單" description="委外維修單管理" />

      <DataTable
        columns={columns}
        data={data?.items ?? []}
        meta={data?.meta}
        loading={isFetching}
        page={page}
        onPageChange={setPage}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="搜尋委外單號 / 設備序號…"
        onRowClick={(row) => router.push(`/outsourcing/${row.id}`)}
        toolbar={
          <>
            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-44"
              aria-label="狀態篩選"
            >
              <option value="">全部狀態</option>
              {(Object.keys(OUTSOURCING_STATUS_LABELS) as OutsourcingStatus[]).map((value) => (
                <option key={value} value={value}>
                  {OUTSOURCING_STATUS_LABELS[value]}
                </option>
              ))}
            </Select>
            <Select
              value={overdue}
              onChange={(e) => {
                setOverdue(e.target.value);
                setPage(1);
              }}
              className="w-32"
              aria-label="逾期篩選"
            >
              <option value="">全部</option>
              <option value="true">僅逾期</option>
            </Select>
          </>
        }
      />
    </RequirePermission>
  );
}
