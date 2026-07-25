'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { FormDialog } from '@/components/common/FormDialog';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
import { EnumBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { useListState } from '@/hooks/useListState';
import { repairCasesApi, type RepairCaseListParams } from '@/lib/api/repair-cases';
import { customersApi } from '@/lib/api/resources';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback, feedbackApiError } from '@/lib/feedback';
import { formatDate, formatMoney } from '@/lib/format';
import { downloadBlob } from '@/lib/utils';
import { PERM } from '@/lib/permissions';
import {
  CASE_STATUS_LABELS,
  CASE_STATUS_TONES,
  type CaseStatus,
} from '@/lib/enums';
import type { RepairCase, RepairCaseSummary } from '@/types/models';

const schema = z.object({
  customerId: z.string().min(1, '請選擇客戶'),
  projectNo: z.string().max(50).optional().or(z.literal('')),
  receivedDate: z.string().optional().or(z.literal('')),
  isUrgent: z.boolean(),
  deviceCount: z.coerce.number().int('必須為整數').min(0, '不可為負數').max(500),
  remarks: z.string().max(500).optional().or(z.literal('')),
});
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = {
  customerId: '',
  projectNo: '',
  receivedDate: '',
  isUrgent: false,
  deviceCount: 0,
  remarks: '',
};

const FORM_ID = 'repair-case-create-form';

function SummaryChips({ summary }: { summary?: RepairCaseSummary }) {
  if (!summary) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Badge variant="secondary">共{summary.total}台</Badge>
      {summary.completed > 0 ? <Badge variant="success">完成{summary.completed}</Badge> : null}
      {summary.overdue > 0 ? <Badge variant="destructive">逾期{summary.overdue}</Badge> : null}
    </div>
  );
}

export default function RepairCasesPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { page, setPage, search, setSearch, params } = useListState();
  const [status, setStatus] = useState('');
  const [urgent, setUrgent] = useState('');
  const [overdue, setOverdue] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const listParams: RepairCaseListParams = useMemo(
    () => ({
      ...params,
      status: status || undefined,
      urgent: urgent ? urgent === 'true' : undefined,
      overdue: overdue ? overdue === 'true' : undefined,
    }),
    [params, status, urgent, overdue],
  );

  const { data, isFetching } = useQuery({
    queryKey: queryKeys.list('repair-cases', listParams),
    queryFn: () => repairCasesApi.list(listParams),
    placeholderData: keepPreviousData,
  });

  const { data: customers } = useQuery({
    queryKey: queryKeys.list('customers', { page: 1, pageSize: 200 }),
    queryFn: () => customersApi.list({ page: 1, pageSize: 200 }),
    enabled: dialogOpen,
  });

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  const createMutation = useMutation({
    mutationFn: (values: FormValues) =>
      repairCasesApi.create({
        customerId: values.customerId,
        projectNo: values.projectNo || undefined,
        receivedDate: values.receivedDate || undefined,
        isUrgent: values.isUrgent,
        remarks: values.remarks || undefined,
        deviceCount: values.deviceCount > 0 ? values.deviceCount : undefined,
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['repair-cases'] });
      feedback.success(`已建立送修單 ${created.repairReceiptNo}`);
      setDialogOpen(false);
      router.push(`/repair-cases/${created.id}`);
    },
  });

  async function onSubmit(values: FormValues) {
    try {
      await createMutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  async function onExport() {
    try {
      setExporting(true);
      const blob = await repairCasesApi.exportCsv(listParams);
      downloadBlob(blob, `repair-cases-${new Date().toISOString().slice(0, 10)}.csv`);
      feedback.success('已匯出 CSV');
    } catch (err) {
      feedbackApiError(err);
    } finally {
      setExporting(false);
    }
  }

  const columns = useMemo<ColumnDef<RepairCase>[]>(
    () => [
      {
        accessorKey: 'repairReceiptNo',
        header: '送修單號',
        cell: ({ row }) => (
          <span className="font-medium text-primary">{row.original.repairReceiptNo}</span>
        ),
      },
      {
        accessorKey: 'receivedDate',
        header: '收件日期',
        cell: ({ row }) => formatDate(row.original.receivedDate),
      },
      { accessorKey: 'customerName', header: '客戶', cell: ({ row }) => row.original.customerName || '—' },
      { accessorKey: 'projectNo', header: '專案編號', cell: ({ row }) => row.original.projectNo || '—' },
      {
        accessorKey: 'isUrgent',
        header: '急件',
        cell: ({ row }) =>
          row.original.isUrgent ? <Badge variant="destructive">急件</Badge> : <span className="text-muted-foreground">—</span>,
      },
      {
        accessorKey: 'caseStatus',
        header: '狀態',
        cell: ({ row }) => (
          <EnumBadge value={row.original.caseStatus} labels={CASE_STATUS_LABELS} tones={CASE_STATUS_TONES} />
        ),
      },
      {
        id: 'summary',
        header: '設備概況',
        cell: ({ row }) => <SummaryChips summary={row.original.summary} />,
      },
      {
        accessorKey: 'totalGrossAmount',
        header: '含稅總額',
        cell: ({ row }) => formatMoney(row.original.totalGrossAmount),
      },
    ],
    [],
  );

  return (
    <RequirePermission code={PERM.RepairCaseView}>
      <PageHeader
        title="送修案件"
        description="送修單管理（案件表頭＋設備明細）"
        actions={
          <>
            <PermissionGate code={PERM.RepairCaseExport}>
              <Button variant="outline" onClick={onExport} disabled={exporting}>
                <Download className="h-4 w-4" />
                {exporting ? '匯出中…' : 'CSV匯出'}
              </Button>
            </PermissionGate>
            <PermissionGate code={PERM.RepairCaseCreate}>
              <Button
                onClick={() => {
                  form.reset(EMPTY);
                  setDialogOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                新增送修單
              </Button>
            </PermissionGate>
          </>
        }
      />

      <DataTable
        columns={columns}
        data={data?.items ?? []}
        meta={data?.meta}
        loading={isFetching}
        page={page}
        onPageChange={setPage}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="搜尋送修單號 / 客戶 / 專案編號…"
        onRowClick={(row) => router.push(`/repair-cases/${row.id}`)}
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
              {(Object.keys(CASE_STATUS_LABELS) as CaseStatus[]).map((value) => (
                <option key={value} value={value}>
                  {CASE_STATUS_LABELS[value]}
                </option>
              ))}
            </Select>
            <Select
              value={urgent}
              onChange={(e) => {
                setUrgent(e.target.value);
                setPage(1);
              }}
              className="w-32"
              aria-label="急件篩選"
            >
              <option value="">全部件別</option>
              <option value="true">急件</option>
              <option value="false">一般</option>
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

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="新增送修單"
        formId={FORM_ID}
        submitLabel="建立"
        submitting={createMutation.isPending}
      >
        <Form {...form}>
          <form id={FORM_ID} onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="customerId"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>客戶</FormLabel>
                  <FormControl>
                    <Select autoFocus {...field}>
                      <option value="">請選擇客戶…</option>
                      {(customers?.items ?? []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="projectNo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>專案編號</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="receivedDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>收件日期</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="deviceCount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>預建設備列數</FormLabel>
                  <FormControl>
                    <Input type="number" min={0} max={500} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="isUrgent"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>急件</FormLabel>
                  <FormControl>
                    <label className="flex h-10 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={field.value}
                        onChange={(e) => field.onChange(e.target.checked)}
                      />
                      標記為急件
                    </label>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="remarks"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>備註</FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {form.formState.errors.root ? (
              <p className="text-sm text-destructive sm:col-span-2">
                {form.formState.errors.root.message}
              </p>
            ) : null}
          </form>
        </Form>
      </FormDialog>
    </RequirePermission>
  );
}
