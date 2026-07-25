'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { FormDialog } from '@/components/common/FormDialog';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
import { EnumBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { useListState } from '@/hooks/useListState';
import { quotationsApi, type QuotationListParams } from '@/lib/api/quotations';
import { repairCasesApi } from '@/lib/api/repair-cases';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback } from '@/lib/feedback';
import { formatDate, formatMoney } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import {
  QUOTATION_STATUS_LABELS,
  QUOTATION_STATUS_TONES,
  type QuotationStatus,
} from '@/lib/enums';
import type { Quotation } from '@/types/models';

import {
  EMPTY_ITEM,
  QuotationItemsEditor,
  quotationItemsSchema,
  type QuotationItemsFormShape,
} from './items-editor';

const createSchema = z.object({
  repairCaseId: z.string().min(1, '請選擇送修案件'),
  validUntil: z.string().optional().or(z.literal('')),
  items: quotationItemsSchema,
});
type CreateValues = z.infer<typeof createSchema>;

const FORM_ID = 'quotation-create-form';

export default function QuotationsPage() {
  const router = useRouter();
  const { page, setPage, search, setSearch, params } = useListState();
  const [status, setStatus] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [caseSearch, setCaseSearch] = useState('');

  const listParams: QuotationListParams = useMemo(
    () => ({ ...params, status: status || undefined }),
    [params, status],
  );

  const { data, isFetching } = useQuery({
    queryKey: queryKeys.list('quotations', listParams),
    queryFn: () => quotationsApi.list(listParams),
    placeholderData: keepPreviousData,
  });

  const form = useForm<CreateValues>({
    resolver: zodResolver(createSchema),
    defaultValues: { repairCaseId: '', validUntil: '', items: [{ ...EMPTY_ITEM }] },
  });
  const selectedCaseId = form.watch('repairCaseId');

  // Search repair cases for the picker.
  const { data: caseOptions } = useQuery({
    queryKey: queryKeys.list('repair-cases', { page: 1, pageSize: 20, search: caseSearch || undefined, picker: true }),
    queryFn: () => repairCasesApi.list({ page: 1, pageSize: 20, search: caseSearch || undefined }),
    enabled: dialogOpen,
    placeholderData: keepPreviousData,
  });

  // Devices of the selected case for per-item device picker.
  const { data: selectedCase } = useQuery({
    queryKey: queryKeys.detail('repair-cases', selectedCaseId),
    queryFn: () => repairCasesApi.get(selectedCaseId),
    enabled: dialogOpen && Boolean(selectedCaseId),
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateValues) =>
      quotationsApi.create({
        repairCaseId: values.repairCaseId,
        validUntil: values.validUntil || undefined,
        items: values.items.map((item) => ({
          repairCaseDeviceId: item.repairCaseDeviceId || undefined,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      }),
    onSuccess: (created) => {
      feedback.success(`已建立報價單 ${created.quotationNo}`);
      setDialogOpen(false);
      router.push(`/quotations/${created.id}`);
    },
  });

  async function onSubmit(values: CreateValues) {
    try {
      await createMutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  const columns = useMemo<ColumnDef<Quotation>[]>(
    () => [
      {
        accessorKey: 'quotationNo',
        header: '報價單號',
        cell: ({ row }) => <span className="font-medium text-primary">{row.original.quotationNo}</span>,
      },
      { accessorKey: 'repairReceiptNo', header: '送修單號', cell: ({ row }) => row.original.repairReceiptNo || '—' },
      { accessorKey: 'customerName', header: '客戶', cell: ({ row }) => row.original.customerName || '—' },
      {
        accessorKey: 'currentVersionNo',
        header: '版本',
        cell: ({ row }) => `v${row.original.currentVersionNo}`,
      },
      {
        accessorKey: 'status',
        header: '狀態',
        cell: ({ row }) => (
          <EnumBadge value={row.original.status} labels={QUOTATION_STATUS_LABELS} tones={QUOTATION_STATUS_TONES} />
        ),
      },
      {
        id: 'grossAmount',
        header: '含稅金額',
        cell: ({ row }) =>
          formatMoney(row.original.currentVersion?.grossAmount ?? row.original.grossAmount),
      },
      {
        accessorKey: 'validUntil',
        header: '有效期限',
        cell: ({ row }) => formatDate(row.original.validUntil),
      },
    ],
    [],
  );

  return (
    <RequirePermission code={PERM.QuotationView}>
      <PageHeader
        title="報價單"
        description="報價單管理（版本化報價）"
        actions={
          <PermissionGate code={PERM.QuotationCreate}>
            <Button
              onClick={() => {
                form.reset({ repairCaseId: '', validUntil: '', items: [{ ...EMPTY_ITEM }] });
                setCaseSearch('');
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              新增報價單
            </Button>
          </PermissionGate>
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
        searchPlaceholder="搜尋報價單號 / 送修單號 / 客戶…"
        onRowClick={(row) => router.push(`/quotations/${row.id}`)}
        toolbar={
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
            {(Object.keys(QUOTATION_STATUS_LABELS) as QuotationStatus[]).map((value) => (
              <option key={value} value={value}>
                {QUOTATION_STATUS_LABELS[value]}
              </option>
            ))}
          </Select>
        }
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="新增報價單"
        formId={FORM_ID}
        submitLabel="建立"
        submitting={createMutation.isPending}
        className="max-w-3xl"
      >
        <Form {...form}>
          <form id={FORM_ID} onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="quotation-case-search">搜尋送修案件</Label>
                <Input
                  id="quotation-case-search"
                  autoFocus
                  value={caseSearch}
                  onChange={(e) => setCaseSearch(e.target.value)}
                  placeholder="輸入送修單號 / 客戶關鍵字…"
                />
              </div>
              <FormField
                control={form.control}
                name="repairCaseId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>送修案件</FormLabel>
                    <FormControl>
                      <Select {...field}>
                        <option value="">請選擇案件…</option>
                        {(caseOptions?.items ?? []).map((rc) => (
                          <option key={rc.id} value={rc.id}>
                            {rc.repairReceiptNo} — {rc.customerName ?? ''}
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
                name="validUntil"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>有效期限</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <QuotationItemsEditor
              form={form as unknown as UseFormReturn<QuotationItemsFormShape>}
              devices={selectedCase?.devices ?? []}
            />
            {(() => {
              const itemsError = form.formState.errors.items as
                | { message?: string; root?: { message?: string } }
                | undefined;
              const message = itemsError?.root?.message ?? itemsError?.message;
              return message ? <p className="text-sm text-destructive">{message}</p> : null;
            })()}
            {form.formState.errors.root ? (
              <p className="text-sm text-destructive">{form.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>
    </RequirePermission>
  );
}
