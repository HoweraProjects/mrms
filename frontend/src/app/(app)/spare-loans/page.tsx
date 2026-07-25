'use client';

import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Undo2 } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { FormDialog } from '@/components/common/FormDialog';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { useListState } from '@/hooks/useListState';
import { spareLoansApi } from '@/lib/api/spares';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback } from '@/lib/feedback';
import { formatDate, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PERM } from '@/lib/permissions';
import { isPastDate, type SpareLoanRow } from '@/components/feature/backend-types';

const RESOURCE = 'spare-loans';

const returnSchema = z.object({
  checked: z.boolean(),
  note: z.string().max(500).optional().or(z.literal('')),
});
type ReturnValues = z.infer<typeof returnSchema>;

const RETURN_FORM_ID = 'spare-loan-return-form';

function SpareLoansContent() {
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const { page, setPage, search, setSearch, params } = useListState();
  const [openOnly, setOpenOnly] = useState(searchParams.get('openOnly') === 'true');
  const [returning, setReturning] = useState<SpareLoanRow | null>(null);

  const listParams = useMemo(
    () => ({ ...params, openOnly: openOnly || undefined }),
    [params, openOnly],
  );

  const { data, isFetching } = useQuery({
    queryKey: queryKeys.list(RESOURCE, listParams),
    queryFn: () => spareLoansApi.list(listParams),
    placeholderData: keepPreviousData,
  });

  const form = useForm<ReturnValues>({
    resolver: zodResolver(returnSchema),
    defaultValues: { checked: true, note: '' },
  });

  const returnMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: ReturnValues }) =>
      spareLoansApi.return(id, { checked: values.checked, note: values.note || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [RESOURCE] });
      qc.invalidateQueries({ queryKey: ['spare-devices'] });
      feedback.success('備品已歸還');
      setReturning(null);
    },
  });

  function openReturn(row: SpareLoanRow) {
    setReturning(row);
    form.reset({ checked: true, note: '' });
  }

  async function onSubmitReturn(values: ReturnValues) {
    if (!returning) return;
    try {
      await returnMutation.mutateAsync({ id: returning.id, values });
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  const columns = useMemo<ColumnDef<SpareLoanRow>[]>(
    () => [
      {
        accessorKey: 'spareSerial',
        header: '備品序號',
        cell: ({ row }) => <span className="font-medium">{row.original.spareSerial || '—'}</span>,
      },
      {
        accessorKey: 'deviceSerial',
        header: '送修設備序號',
        cell: ({ row }) => row.original.deviceSerial || '—',
      },
      {
        accessorKey: 'repairReceiptNo',
        header: '送修單號',
        // LoanDto carries no repairCaseId — show the receipt number as text.
        cell: ({ row }) => row.original.repairReceiptNo || '—',
      },
      {
        accessorKey: 'loanedAt',
        header: '借出時間',
        cell: ({ row }) => formatDateTime(row.original.loanedAt),
      },
      {
        accessorKey: 'dueDate',
        header: '應歸還日',
        cell: ({ row }) => {
          const overdue = !row.original.returnedAt && isPastDate(row.original.dueDate);
          return (
            <span className={cn(overdue && 'font-semibold text-red-600')}>
              {formatDate(row.original.dueDate)}
              {overdue ? <Badge variant="destructive" className="ml-2">逾期</Badge> : null}
            </span>
          );
        },
      },
      {
        accessorKey: 'returnedAt',
        header: '歸還時間',
        cell: ({ row }) => formatDateTime(row.original.returnedAt),
      },
      {
        accessorKey: 'returnChecked',
        header: '檢查',
        cell: ({ row }) =>
          row.original.returnedAt ? (
            row.original.returnChecked ? (
              <Badge variant="success">檢查合格</Badge>
            ) : (
              <Badge variant="warning">未合格</Badge>
            )
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) =>
          !row.original.returnedAt ? (
            <PermissionGate code={PERM.SpareEdit}>
              <Button variant="outline" size="sm" onClick={() => openReturn(row.original)}>
                <Undo2 className="h-4 w-4" />
                歸還
              </Button>
            </PermissionGate>
          ) : null,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <RequirePermission code={PERM.SpareView}>
      <PageHeader title="借出紀錄" description="備品借出與歸還管理" />

      <DataTable
        columns={columns}
        data={(data?.items ?? []) as unknown as SpareLoanRow[]}
        meta={data?.meta}
        loading={isFetching}
        page={page}
        onPageChange={setPage}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="搜尋備品序號 / 送修單號…"
        toolbar={
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={openOnly}
              onChange={(e) => {
                setOpenOnly(e.target.checked);
                setPage(1);
              }}
            />
            僅顯示未歸還
          </label>
        }
      />

      <FormDialog
        open={Boolean(returning)}
        onOpenChange={(open) => (!open ? setReturning(null) : undefined)}
        title={`歸還備品 — ${returning?.spareSerial ?? ''}`}
        formId={RETURN_FORM_ID}
        submitLabel="歸還"
        submitting={returnMutation.isPending}
      >
        <Form {...form}>
          <form
            id={RETURN_FORM_ID}
            onSubmit={form.handleSubmit(onSubmitReturn)}
            className="grid grid-cols-1 gap-4"
          >
            <FormField
              control={form.control}
              name="checked"
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={field.value}
                        onChange={(e) => field.onChange(e.target.checked)}
                      />
                      檢查合格
                    </label>
                  </FormControl>
                  <FormDescription>
                    未勾選「檢查合格」則備品歸還後將進入維修狀態。
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="note"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>備註</FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {form.formState.errors.root ? (
              <p className="text-sm text-destructive">{form.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>
    </RequirePermission>
  );
}

export default function SpareLoansPage() {
  return (
    <Suspense fallback={null}>
      <SpareLoansContent />
    </Suspense>
  );
}
