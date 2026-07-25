'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { FormDialog } from '@/components/common/FormDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RowActions } from '@/components/common/RowActions';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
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
import {
  devicesMasterApi,
  type DeviceMasterBody,
  type DeviceMasterListParams,
} from '@/lib/api/devices-master';
import { customersApi, productsApi } from '@/lib/api/resources';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback } from '@/lib/feedback';
import { formatDate } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import { WarrantyBadge } from '@/components/feature/WarrantyBadge';
import type { DeviceMasterRow } from '@/components/feature/backend-types';

const RESOURCE = 'devices-master';

const schema = z.object({
  serialNumber: z.string().min(1, '請輸入序號').max(100),
  productId: z.string().min(1, '請選擇產品'),
  customerId: z.string().optional().or(z.literal('')),
  purchasedDate: z.string().optional().or(z.literal('')),
  warrantyStart: z.string().optional().or(z.literal('')),
  warrantyEnd: z.string().optional().or(z.literal('')),
  location: z.string().max(100).optional().or(z.literal('')),
  isActive: z.boolean(),
  note: z.string().max(500).optional().or(z.literal('')),
});
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = {
  serialNumber: '',
  productId: '',
  customerId: '',
  purchasedDate: '',
  warrantyStart: '',
  warrantyEnd: '',
  location: '',
  isActive: true,
  note: '',
};

const FORM_ID = 'device-master-form';

export default function DevicesMasterPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { page, setPage, search, setSearch, params } = useListState();
  const [customerId, setCustomerId] = useState('');

  const [editing, setEditing] = useState<DeviceMasterRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState<DeviceMasterRow | null>(null);

  const listParams: DeviceMasterListParams = useMemo(
    () => ({ ...params, customerId: customerId || undefined }),
    [params, customerId],
  );

  const { data, isFetching } = useQuery({
    queryKey: queryKeys.list(RESOURCE, listParams),
    queryFn: () => devicesMasterApi.list(listParams),
    placeholderData: keepPreviousData,
  });

  const { data: customers } = useQuery({
    queryKey: queryKeys.list('customers', { page: 1, pageSize: 200 }),
    queryFn: () => customersApi.list({ page: 1, pageSize: 200 }),
  });

  const { data: products } = useQuery({
    queryKey: queryKeys.list('products', { page: 1, pageSize: 200 }),
    queryFn: () => productsApi.list({ page: 1, pageSize: 200 }),
    enabled: dialogOpen,
  });

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  function invalidate() {
    qc.invalidateQueries({ queryKey: [RESOURCE] });
  }

  const upsertMutation = useMutation({
    mutationFn: (values: FormValues) => {
      // Backend UpsertDeviceRequest uses `purchasedDate` / `isActive`; the
      // shared DeviceMasterBody misses those keys, so cast the wider object.
      const body = {
        serialNumber: values.serialNumber,
        productId: values.productId,
        customerId: values.customerId || undefined,
        purchasedDate: values.purchasedDate || undefined,
        warrantyStart: values.warrantyStart || undefined,
        warrantyEnd: values.warrantyEnd || undefined,
        location: values.location || undefined,
        isActive: values.isActive,
        note: values.note || undefined,
        version: editing?.version,
      } as DeviceMasterBody;
      return editing
        ? devicesMasterApi.update(editing.id, body)
        : devicesMasterApi.create(body);
    },
    onSuccess: () => {
      invalidate();
      feedback.success(editing ? '設備已更新' : '設備已新增');
      setDialogOpen(false);
    },
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => devicesMasterApi.remove(id),
    onSuccess: () => {
      invalidate();
      feedback.success('設備已刪除');
    },
  });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(row: DeviceMasterRow) {
    setEditing(row);
    form.reset({
      serialNumber: row.serialNumber,
      productId: row.productId ?? '',
      customerId: row.customerId ?? '',
      purchasedDate: row.purchasedDate ?? '',
      warrantyStart: row.warrantyStart ?? '',
      warrantyEnd: row.warrantyEnd ?? '',
      location: row.location ?? '',
      isActive: row.isActive ?? true,
      note: row.note ?? '',
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: FormValues) {
    try {
      await upsertMutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  const columns = useMemo<ColumnDef<DeviceMasterRow>[]>(
    () => [
      {
        accessorKey: 'serialNumber',
        header: '序號',
        cell: ({ row }) => <span className="font-medium">{row.original.serialNumber}</span>,
      },
      {
        accessorKey: 'productName',
        header: '產品',
        cell: ({ row }) => row.original.productName || '—',
      },
      {
        accessorKey: 'customerName',
        header: '客戶',
        cell: ({ row }) => row.original.customerName || '—',
      },
      {
        accessorKey: 'warrantyEnd',
        header: '保固到期',
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span>{formatDate(row.original.warrantyEnd)}</span>
            <WarrantyBadge warrantyEnd={row.original.warrantyEnd} />
          </div>
        ),
      },
      {
        accessorKey: 'location',
        header: '位置',
        cell: ({ row }) => row.original.location || '—',
      },
      {
        accessorKey: 'isActive',
        header: '啟用',
        cell: ({ row }) =>
          row.original.isActive === false ? (
            <Badge variant="muted">停用</Badge>
          ) : (
            <Badge variant="success">啟用</Badge>
          ),
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <div onClick={(e) => e.stopPropagation()}>
            <RowActions
              onEdit={() => openEdit(row.original)}
              onDelete={() => setDeleting(row.original)}
              editPermission={PERM.MasterDataEdit}
              deletePermission={PERM.MasterDataDelete}
            />
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <RequirePermission code={PERM.MasterDataView}>
      <PageHeader
        title="設備主檔"
        description="客戶設備基本資料與保固管理"
        actions={
          <PermissionGate code={PERM.MasterDataCreate}>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新增設備
            </Button>
          </PermissionGate>
        }
      />

      <DataTable
        columns={columns}
        data={(data?.items ?? []) as unknown as DeviceMasterRow[]}
        meta={data?.meta}
        loading={isFetching}
        page={page}
        onPageChange={setPage}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="搜尋設備序號…"
        onRowClick={(row) => router.push(`/master/devices/${row.id}`)}
        toolbar={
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
        }
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? '編輯設備' : '新增設備'}
        formId={FORM_ID}
        submitting={upsertMutation.isPending}
      >
        <Form {...form}>
          <form
            id={FORM_ID}
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <FormField
              control={form.control}
              name="serialNumber"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>序號</FormLabel>
                  <FormControl>
                    <Input autoFocus {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="productId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>產品</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="">請選擇產品…</option>
                      {(products?.items ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} — {p.name}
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
              name="customerId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>客戶</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="">（未指定）</option>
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
              name="purchasedDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>購買日期</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="warrantyStart"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>保固起日</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="warrantyEnd"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>保固迄日</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="location"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>位置</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="isActive"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>啟用</FormLabel>
                  <FormControl>
                    <label className="flex h-10 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-primary"
                        checked={field.value}
                        onChange={(e) => field.onChange(e.target.checked)}
                      />
                      啟用此設備
                    </label>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="note"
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

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="刪除設備"
        description={`確定要刪除設備「${deleting?.serialNumber ?? ''}」嗎？此動作無法復原。`}
        confirmLabel="刪除"
        variant="destructive"
        onConfirm={async () => {
          if (deleting) await removeMutation.mutateAsync(deleting.id).catch(() => undefined);
          setDeleting(null);
        }}
      />
    </RequirePermission>
  );
}
