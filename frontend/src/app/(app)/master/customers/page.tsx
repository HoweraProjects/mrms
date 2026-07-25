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
import { customersApi } from '@/lib/api/resources';
import { applyServerErrors } from '@/lib/form-errors';
import { PERM } from '@/lib/permissions';
import type { Customer } from '@/types/models';

const schema = z.object({
  code: z.string().min(1, '請輸入客戶代碼').max(50),
  name: z.string().min(1, '請輸入客戶名稱').max(200),
  taxId: z.string().max(20).optional().or(z.literal('')),
  contactName: z.string().max(100).optional().or(z.literal('')),
  contactPhone: z.string().max(50).optional().or(z.literal('')),
  contactEmail: z.string().email('電子郵件格式不正確').optional().or(z.literal('')),
  address: z.string().max(300).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = {
  code: '',
  name: '',
  taxId: '',
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  address: '',
  status: 'ACTIVE',
};

const FORM_ID = 'customer-form';

export default function CustomersPage() {
  const { page, setPage, search, setSearch, params } = useListState();
  const { data, isFetching } = useResourceList('customers', customersApi, params);
  const { create, update, remove } = useResourceMutations('customers', customersApi);

  const [editing, setEditing] = useState<Customer | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState<Customer | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(customer: Customer) {
    setEditing(customer);
    form.reset({
      code: customer.code,
      name: customer.name,
      taxId: customer.taxId ?? '',
      contactName: customer.contactName ?? '',
      contactPhone: customer.contactPhone ?? '',
      contactEmail: customer.contactEmail ?? '',
      address: customer.address ?? '',
      status: customer.status,
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: FormValues) {
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, body: values });
      } else {
        await create.mutateAsync(values);
      }
      setDialogOpen(false);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  const columns = useMemo<ColumnDef<Customer>[]>(
    () => [
      { accessorKey: 'code', header: '客戶代碼' },
      { accessorKey: 'name', header: '客戶名稱' },
      { accessorKey: 'taxId', header: '統一編號', cell: ({ row }) => row.original.taxId || '—' },
      {
        accessorKey: 'contactName',
        header: '聯絡人',
        cell: ({ row }) => row.original.contactName || '—',
      },
      {
        accessorKey: 'contactPhone',
        header: '聯絡電話',
        cell: ({ row }) => row.original.contactPhone || '—',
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
        title="客戶主檔"
        description="管理客戶基本資料"
        actions={
          <PermissionGate code={PERM.MasterDataCreate}>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新增客戶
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
        searchPlaceholder="搜尋客戶代碼 / 名稱…"
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? '編輯客戶' : '新增客戶'}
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
                  <FormLabel>客戶代碼</FormLabel>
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
                  <FormLabel>客戶名稱</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="taxId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>統一編號</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="contactName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>聯絡人</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="contactPhone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>聯絡電話</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="contactEmail"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>電子郵件</FormLabel>
                  <FormControl>
                    <Input type="email" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="address"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>地址</FormLabel>
                  <FormControl>
                    <Input {...field} />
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
        title="刪除客戶"
        description={`確定要刪除客戶「${deleting?.name ?? ''}」嗎？此動作無法復原。`}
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
