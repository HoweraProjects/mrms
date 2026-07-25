'use client';

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { FormDialog } from '@/components/common/FormDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RowActions } from '@/components/common/RowActions';
import { RequirePermission } from '@/components/common/RequirePermission';
import { ActiveStatusBadge } from '@/components/common/StatusBadge';
import { PermissionGate } from '@/components/common/PermissionGate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { useResourceList, useResourceMutations } from '@/hooks/useCrud';
import { productsApi } from '@/lib/api/resources';
import { applyServerErrors } from '@/lib/form-errors';
import { formatMoney } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import type { Product } from '@/types/models';

const schema = z.object({
  code: z.string().min(1, '請輸入產品代碼').max(50),
  name: z.string().min(1, '請輸入產品名稱').max(200),
  category: z.string().max(100).optional().or(z.literal('')),
  model: z.string().max(100).optional().or(z.literal('')),
  unit: z.string().max(20).optional().or(z.literal('')),
  standardPrice: z
    .union([z.coerce.number().min(0, '價格不可為負'), z.nan()])
    .optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = {
  code: '',
  name: '',
  category: '',
  model: '',
  unit: '',
  standardPrice: undefined,
  status: 'ACTIVE',
};

const FORM_ID = 'product-form';

export default function ProductsPage() {
  const { page, setPage, search, setSearch, params } = useListState();
  const { data, isFetching } = useResourceList('products', productsApi, params);
  const { create, update, remove } = useResourceMutations('products', productsApi);

  const [editing, setEditing] = useState<Product | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState<Product | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    form.reset({
      code: product.code,
      name: product.name,
      category: product.category ?? '',
      model: product.model ?? '',
      unit: product.unit ?? '',
      standardPrice: product.standardPrice ?? undefined,
      status: product.status,
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: FormValues) {
    const payload = {
      ...values,
      standardPrice:
        values.standardPrice == null || Number.isNaN(values.standardPrice)
          ? null
          : values.standardPrice,
    };
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, body: payload });
      } else {
        await create.mutateAsync(payload);
      }
      setDialogOpen(false);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  const columns = useMemo<ColumnDef<Product>[]>(
    () => [
      { accessorKey: 'code', header: '產品代碼' },
      { accessorKey: 'name', header: '產品名稱' },
      { accessorKey: 'category', header: '類別', cell: ({ row }) => row.original.category || '—' },
      { accessorKey: 'model', header: '型號', cell: ({ row }) => row.original.model || '—' },
      {
        accessorKey: 'standardPrice',
        header: '標準價格',
        cell: ({ row }) => formatMoney(row.original.standardPrice),
      },
      {
        accessorKey: 'status',
        header: '狀態',
        cell: ({ row }) => <ActiveStatusBadge status={row.original.status} />,
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <RowActions
            onEdit={() => openEdit(row.original)}
            onDelete={() => setDeleting(row.original)}
            editPermission={PERM.MasterDataEdit}
            deletePermission={PERM.MasterDataDelete}
          />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const submitting = create.isPending || update.isPending;

  return (
    <RequirePermission code={PERM.MasterDataView}>
      <PageHeader
        title="產品主檔"
        description="管理產品基本資料"
        actions={
          <PermissionGate code={PERM.MasterDataCreate}>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新增產品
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
        searchPlaceholder="搜尋產品代碼 / 名稱…"
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? '編輯產品' : '新增產品'}
        formId={FORM_ID}
        submitting={submitting}
      >
        <Form {...form}>
          <form id={FORM_ID} onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>產品代碼</FormLabel>
                  <FormControl>
                    <Input autoFocus {...field} />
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
                  <FormLabel>產品名稱</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>類別</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="model"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>型號</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="unit"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>單位</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="standardPrice"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>標準價格 (TWD)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      value={field.value ?? ''}
                      onChange={(e) => field.onChange(e.target.value === '' ? undefined : e.target.valueAsNumber)}
                      onBlur={field.onBlur}
                      name={field.name}
                      ref={field.ref}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>狀態</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="ACTIVE">啟用</option>
                      <option value="INACTIVE">停用</option>
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </form>
        </Form>
      </FormDialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="刪除產品"
        description={`確定要刪除產品「${deleting?.name ?? ''}」嗎？此動作無法復原。`}
        confirmLabel="刪除"
        variant="destructive"
        onConfirm={async () => {
          if (deleting) await remove.mutateAsync(deleting.id);
          setDeleting(null);
        }}
      />
    </RequirePermission>
  );
}
