'use client';

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { FormDialog } from '@/components/common/FormDialog';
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
import { outsourcingVendorsApi } from '@/lib/api/outsourcing';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback } from '@/lib/feedback';
import { PERM } from '@/lib/permissions';
import type { OutsourcingVendor } from '@/types/models';

const schema = z.object({
  code: z.string().min(1, '請輸入廠商代碼').max(50),
  name: z.string().min(1, '請輸入廠商名稱').max(200),
  contactName: z.string().max(100).optional().or(z.literal('')),
  phone: z.string().max(50).optional().or(z.literal('')),
  email: z.string().email('電子郵件格式不正確').optional().or(z.literal('')),
  address: z.string().max(300).optional().or(z.literal('')),
  note: z.string().max(500).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = {
  code: '',
  name: '',
  contactName: '',
  phone: '',
  email: '',
  address: '',
  note: '',
  status: 'ACTIVE',
};

const FORM_ID = 'vendor-form';
const RESOURCE = 'outsourcing-vendors';

export default function VendorsPage() {
  const qc = useQueryClient();
  const { page, setPage, search, setSearch, params } = useListState();
  const [editing, setEditing] = useState<OutsourcingVendor | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const { data, isFetching } = useQuery({
    queryKey: queryKeys.list(RESOURCE, params),
    queryFn: () => outsourcingVendorsApi.list(params),
    placeholderData: keepPreviousData,
  });

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  const invalidate = () => qc.invalidateQueries({ queryKey: [RESOURCE] });

  const create = useMutation({
    mutationFn: (values: FormValues) => outsourcingVendorsApi.create(values),
    onSuccess: () => {
      feedback.success('已新增委外廠商');
      invalidate();
    },
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: FormValues & { version?: number } }) =>
      outsourcingVendorsApi.update(id, body),
    onSuccess: () => {
      feedback.success('已更新委外廠商');
      invalidate();
    },
  });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(vendor: OutsourcingVendor) {
    setEditing(vendor);
    form.reset({
      code: vendor.code,
      name: vendor.name,
      contactName: vendor.contactName ?? '',
      phone: vendor.phone ?? '',
      email: vendor.email ?? '',
      address: vendor.address ?? '',
      note: vendor.note ?? '',
      status: vendor.status,
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: FormValues) {
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, body: { ...values, version: editing.version } });
      } else {
        await create.mutateAsync(values);
      }
      setDialogOpen(false);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  const columns = useMemo<ColumnDef<OutsourcingVendor>[]>(
    () => [
      { accessorKey: 'code', header: '廠商代碼' },
      { accessorKey: 'name', header: '廠商名稱' },
      { accessorKey: 'contactName', header: '聯絡人', cell: ({ row }) => row.original.contactName || '—' },
      { accessorKey: 'phone', header: '聯絡電話', cell: ({ row }) => row.original.phone || '—' },
      {
        accessorKey: 'status',
        header: '狀態',
        cell: ({ row }) => <ActiveStatusBadge status={row.original.status} />,
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <RowActions onEdit={() => openEdit(row.original)} editPermission={PERM.MasterDataEdit} />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const submitting = create.isPending || update.isPending;

  return (
    <RequirePermission code={PERM.OutsourcingView}>
      <PageHeader
        title="委外廠商"
        description="管理委外維修廠商主檔"
        actions={
          <PermissionGate code={PERM.MasterDataCreate}>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新增廠商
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
        searchPlaceholder="搜尋廠商代碼 / 名稱…"
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? '編輯廠商' : '新增廠商'}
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
                  <FormLabel>廠商代碼</FormLabel>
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
                  <FormLabel>廠商名稱</FormLabel>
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
              name="phone"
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
              name="email"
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
              name="note"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>備註</FormLabel>
                  <FormControl>
                    <Input {...field} />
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
