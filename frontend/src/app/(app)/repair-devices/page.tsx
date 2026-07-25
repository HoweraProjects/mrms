'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { RequirePermission } from '@/components/common/RequirePermission';
import { EnumBadge, OverdueTag } from '@/components/common/StatusBadge';
import { Select } from '@/components/ui/select';
import { useListState } from '@/hooks/useListState';
import { repairDevicesApi, type RepairDeviceListParams } from '@/lib/api/repair-devices';
import { queryKeys } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import {
  DEVICE_REPAIR_STATUS_LABELS,
  DEVICE_REPAIR_STATUS_TONES,
  REPAIR_METHOD_LABELS,
  labelOf,
  type DeviceRepairStatus,
} from '@/lib/enums';
import type { RepairCaseDevice } from '@/types/models';

export default function RepairDevicesPage() {
  const router = useRouter();
  const { page, setPage, search, setSearch, params } = useListState();
  const [status, setStatus] = useState('');
  const [overdue, setOverdue] = useState('');

  const listParams: RepairDeviceListParams = useMemo(
    () => ({
      ...params,
      status: status || undefined,
      overdue: overdue ? overdue === 'true' : undefined,
    }),
    [params, status, overdue],
  );

  const { data, isFetching } = useQuery({
    queryKey: queryKeys.list('repair-case-devices', listParams),
    queryFn: () => repairDevicesApi.list(listParams),
    placeholderData: keepPreviousData,
  });

  const columns = useMemo<ColumnDef<RepairCaseDevice>[]>(
    () => [
      {
        accessorKey: 'repairReceiptNo',
        header: '送修單號',
        cell: ({ row }) =>
          row.original.repairCaseId ? (
            <Link
              href={`/repair-cases/${row.original.repairCaseId}`}
              className="font-medium text-primary hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {row.original.repairReceiptNo || '—'}
            </Link>
          ) : (
            row.original.repairReceiptNo || '—'
          ),
      },
      { accessorKey: 'customerName', header: '客戶', cell: ({ row }) => row.original.customerName || '—' },
      { accessorKey: 'lineNo', header: '列號' },
      {
        accessorKey: 'serialNumber',
        header: '序號',
        cell: ({ row }) => row.original.serialNumber || <span className="text-muted-foreground">（未填）</span>,
      },
      { accessorKey: 'productName', header: '產品', cell: ({ row }) => row.original.productName || '—' },
      {
        accessorKey: 'repairStatus',
        header: '狀態',
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1">
            <EnumBadge
              value={row.original.repairStatus}
              labels={DEVICE_REPAIR_STATUS_LABELS}
              tones={DEVICE_REPAIR_STATUS_TONES}
            />
            <OverdueTag show={row.original.isOverdue} />
          </div>
        ),
      },
      {
        accessorKey: 'repairMethod',
        header: '維修方式',
        cell: ({ row }) => labelOf(REPAIR_METHOD_LABELS, row.original.repairMethod),
      },
      {
        accessorKey: 'repairEmployeeName',
        header: '維修人員',
        cell: ({ row }) => row.original.repairEmployeeName || '—',
      },
      {
        accessorKey: 'estimatedCompletionDate',
        header: '預計完修',
        cell: ({ row }) => formatDate(row.original.estimatedCompletionDate),
      },
      {
        accessorKey: 'actualCompletionDate',
        header: '實際完修',
        cell: ({ row }) => formatDate(row.original.actualCompletionDate),
      },
    ],
    [],
  );

  return (
    <RequirePermission code={PERM.DeviceRepairView}>
      <PageHeader title="設備維修" description="跨案件的設備維修看板" />

      <DataTable
        columns={columns}
        data={data?.items ?? []}
        meta={data?.meta}
        loading={isFetching}
        page={page}
        onPageChange={setPage}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="搜尋設備序號…"
        onRowClick={(row) => {
          if (row.repairCaseId) router.push(`/repair-cases/${row.repairCaseId}`);
        }}
        toolbar={
          <>
            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-40"
              aria-label="狀態篩選"
            >
              <option value="">全部狀態</option>
              {(Object.keys(DEVICE_REPAIR_STATUS_LABELS) as DeviceRepairStatus[]).map((value) => (
                <option key={value} value={value}>
                  {DEVICE_REPAIR_STATUS_LABELS[value]}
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
