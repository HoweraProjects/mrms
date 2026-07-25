'use client';

import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { contractsApi, type ContractBody, type ContractListParams } from '@/lib/api/contracts';
import { customersApi } from '@/lib/api/resources';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback } from '@/lib/feedback';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PERM } from '@/lib/permissions';
import {
  CONTRACT_STATUS_LABELS,
  CONTRACT_STATUS_TONES,
  type ContractStatus,
} from '@/lib/enums';
import { isWithinDays, type ContractDetail } from '@/components/feature/backend-types';

const RESOURCE = 'contracts';

const createSchema = z.object({
  customerId: z.string().min(1, '請選擇客戶'),
  contractNo: z.string().min(1, '請輸入合約編號').max(50),
  name: z.string().min(1, '請輸入合約名稱').max(200),
  startDate: z.string().optional().or(z.literal('')),
  endDate: z.string().optional().or(z.literal('')),
  coverageSummary: z.string().max(2000).optional().or(z.literal('')),
  terms: z.string().max(4000).optional().or(z.literal('')),
});
type CreateValues = z.infer<typeof createSchema>;

const CREATE_EMPTY: CreateValues = {
  customerId: '',
  contractNo: '',
  name: '',
  startDate: '',
  endDate: '',
  coverageSummary: '',
  terms: '',
};

const CREATE_FORM_ID = 'contract-create-form';

function ContractsContent() {
  const router = useRouter();
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const { page, setPage, search, setSearch, params } = useListState();
  const [customerId, setCustomerId] = useState('');
  const [status, setStatus] = useState('');
  const [expiringSoon, setExpiringSoon] = useState(
    searchParams.get('expiringSoon') === 'true',
  );
  const [dialogOpen, setDialogOpen] = useState(false);

  const listParams: ContractListParams = useMemo(
    () => ({
      ...params,
      customerId: customerId || undefined,
      status: status || undefined,
      expiringSoon: expiringSoon || undefined,
    }),
    [params, customerId, status, expiringSoon],
  );

  const { data, isFetching } = useQuery({
    queryKey: queryKeys.list(RESOURCE, listParams),
    queryFn: () => contractsApi.list(listParams),
    placeholderData: keepPreviousData,
  });

  const { data: customers } = useQuery({
    queryKey: queryKeys.list('customers', { page: 1, pageSize: 200 }),
    queryFn: () => customersApi.list({ page: 1, pageSize: 200 }),
  });

  const form = useForm<CreateValues>({ resolver: zodResolver(createSchema), defaultValues: CREATE_EMPTY });

  const createMutation = useMutation({
    mutationFn: (values: CreateValues) =>
      contractsApi.create({
        customerId: values.customerId,
        contractNo: values.contractNo,
        name: values.name,
        startDate: values.startDate || undefined,
        endDate: values.endDate || undefined,
        coverageSummary: values.coverageSummary || undefined,
        terms: values.terms || undefined,
      } as ContractBody),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: [RESOURCE] });
      feedback.success('合約已建立');
      setDialogOpen(false);
      const id = (created as unknown as { id?: string })?.id;
      if (id) router.push(`/contracts/${id}`);
    },
  });

  async function onSubmit(values: CreateValues) {
    try {
      await createMutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  const columns = useMemo<ColumnDef<ContractDetail>[]>(
    () => [
      {
        accessorKey: 'contractNo',
        header: '合約編號',
        cell: ({ row }) => (
          <span className="font-medium text-primary">{row.original.contractNo}</span>
        ),
      },
      { accessorKey: 'name', header: '合約名稱', cell: ({ row }) => row.original.name || '—' },
      {
        accessorKey: 'customerName',
        header: '客戶',
        cell: ({ row }) => row.original.customerName || '—',
      },
      {
        accessorKey: 'status',
        header: '狀態',
        cell: ({ row }) => (
          <EnumBadge
            value={row.original.status}
            labels={CONTRACT_STATUS_LABELS}
            tones={CONTRACT_STATUS_TONES}
          />
        ),
      },
      {
        accessorKey: 'startDate',
        header: '生效日',
        cell: ({ row }) => formatDate(row.original.startDate),
      },
      {
        accessorKey: 'endDate',
        header: '到期日',
        cell: ({ row }) => {
          const soon = isWithinDays(row.original.endDate, 30);
          return (
            <span className={cn(soon && 'font-semibold text-amber-600')}>
              {formatDate(row.original.endDate)}
            </span>
          );
        },
      },
    ],
    [],
  );

  return (
    <RequirePermission code={PERM.CustomerContractView}>
      <PageHeader
        title="合約"
        description="客戶合約管理（條款異動自動保留版本）"
        actions={
          <PermissionGate code={PERM.CustomerContractCreate}>
            <Button
              onClick={() => {
                form.reset(CREATE_EMPTY);
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              新增合約
            </Button>
          </PermissionGate>
        }
      />

      <DataTable
        columns={columns}
        data={(data?.items ?? []) as unknown as ContractDetail[]}
        meta={data?.meta}
        loading={isFetching}
        page={page}
        onPageChange={setPage}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="搜尋合約編號 / 名稱…"
        onRowClick={(row) => router.push(`/contracts/${row.id}`)}
        toolbar={
          <>
            <Select
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setPage(1);
              }}
              className="w-48"
              aria-label="客戶篩選"
            >
              <option value="">全部客戶</option>
              {(customers?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="w-36"
              aria-label="狀態篩選"
            >
              <option value="">全部狀態</option>
              {(Object.keys(CONTRACT_STATUS_LABELS) as ContractStatus[]).map((value) => (
                <option key={value} value={value}>
                  {CONTRACT_STATUS_LABELS[value]}
                </option>
              ))}
            </Select>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={expiringSoon}
                onChange={(e) => {
                  setExpiringSoon(e.target.checked);
                  setPage(1);
                }}
              />
              即將到期
            </label>
          </>
        }
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="新增合約"
        formId={CREATE_FORM_ID}
        submitLabel="建立"
        submitting={createMutation.isPending}
      >
        <Form {...form}>
          <form
            id={CREATE_FORM_ID}
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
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
              name="contractNo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>合約編號</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>合約名稱</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="startDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>生效日</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="endDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>到期日</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="coverageSummary"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>保固／服務範圍摘要</FormLabel>
                  <FormControl>
                    <Textarea rows={3} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="terms"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>合約條款</FormLabel>
                  <FormControl>
                    <Textarea rows={4} {...field} />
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

export default function ContractsPage() {
  return (
    <Suspense fallback={null}>
      <ContractsContent />
    </Suspense>
  );
}
