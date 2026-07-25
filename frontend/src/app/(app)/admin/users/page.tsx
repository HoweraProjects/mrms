'use client';

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, ShieldCheck } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { FormDialog } from '@/components/common/FormDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RowActions } from '@/components/common/RowActions';
import { RequirePermission } from '@/components/common/RequirePermission';
import { UserStatusBadge } from '@/components/common/StatusBadge';
import { PermissionGate } from '@/components/common/PermissionGate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { useResourceList, useResourceMutations } from '@/hooks/useCrud';
import { rolesApi, usersApi } from '@/lib/api/resources';
import { applyServerErrors } from '@/lib/form-errors';
import { DATA_SCOPE_LABELS } from '@/lib/enums';
import { formatDateTime } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import type { Role, User } from '@/types/models';

const baseSchema = z.object({
  username: z.string().min(1, '請輸入帳號').max(50),
  displayName: z.string().min(1, '請輸入顯示名稱').max(100),
  email: z.string().email('電子郵件格式不正確'),
  dataScope: z.enum(['ALL', 'DEPARTMENT', 'SELF']),
  status: z.enum(['ACTIVE', 'DISABLED', 'LOCKED']),
  password: z.string().optional().or(z.literal('')),
});
type FormValues = z.infer<typeof baseSchema>;

const EMPTY: FormValues = {
  username: '',
  displayName: '',
  email: '',
  dataScope: 'SELF',
  status: 'ACTIVE',
  password: '',
};

const FORM_ID = 'user-form';

export default function UsersPage() {
  const qc = useQueryClient();
  const { page, setPage, search, setSearch, params } = useListState();
  const { data, isFetching } = useResourceList('users', usersApi, params);
  const { create, update, remove } = useResourceMutations('users', usersApi);

  const [editing, setEditing] = useState<User | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState<User | null>(null);
  const [rolesFor, setRolesFor] = useState<User | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(baseSchema), defaultValues: EMPTY });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(user: User) {
    setEditing(user);
    form.reset({
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      dataScope: user.dataScope,
      status: user.status,
      password: '',
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: FormValues) {
    // On create, an initial password is required.
    if (!editing && (!values.password || values.password.length < 8)) {
      form.setError('password', { message: '請設定至少 8 個字元的初始密碼' });
      return;
    }
    const payload: Record<string, unknown> = {
      username: values.username,
      displayName: values.displayName,
      email: values.email,
      dataScope: values.dataScope,
      status: values.status,
    };
    if (values.password) payload.password = values.password;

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

  const columns = useMemo<ColumnDef<User>[]>(
    () => [
      { accessorKey: 'username', header: '帳號' },
      { accessorKey: 'displayName', header: '顯示名稱' },
      { accessorKey: 'email', header: '電子郵件', cell: ({ row }) => row.original.email || '—' },
      {
        id: 'roles',
        header: '角色',
        cell: ({ row }) =>
          row.original.roles?.length ? (
            <div className="flex flex-wrap gap-1">
              {row.original.roles.map((r) => (
                <Badge key={r} variant="secondary">
                  {r}
                </Badge>
              ))}
            </div>
          ) : (
            '—'
          ),
      },
      {
        accessorKey: 'dataScope',
        header: '資料範圍',
        cell: ({ row }) => DATA_SCOPE_LABELS[row.original.dataScope] ?? row.original.dataScope,
      },
      {
        accessorKey: 'status',
        header: '狀態',
        cell: ({ row }) => <UserStatusBadge status={row.original.status} />,
      },
      {
        accessorKey: 'lastLoginAt',
        header: '最後登入',
        cell: ({ row }) => formatDateTime(row.original.lastLoginAt),
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <PermissionGate code={PERM.PermissionManage}>
              <Button
                variant="ghost"
                size="icon"
                aria-label="指派角色"
                onClick={() => setRolesFor(row.original)}
              >
                <ShieldCheck className="h-4 w-4" />
              </Button>
            </PermissionGate>
            <RowActions
              onEdit={() => openEdit(row.original)}
              onDelete={() => setDeleting(row.original)}
              editPermission={PERM.PermissionEdit}
              deletePermission={PERM.PermissionDelete}
            />
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const submitting = create.isPending || update.isPending;

  return (
    <RequirePermission code={PERM.PermissionView}>
      <PageHeader
        title="使用者管理"
        description="管理系統使用者帳號與角色"
        actions={
          <PermissionGate code={PERM.PermissionCreate}>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新增使用者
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
        searchPlaceholder="搜尋帳號 / 名稱…"
      />

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? '編輯使用者' : '新增使用者'}
        formId={FORM_ID}
        submitting={submitting}
      >
        <Form {...form}>
          <form id={FORM_ID} onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>帳號</FormLabel>
                  <FormControl>
                    <Input autoFocus disabled={Boolean(editing)} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="displayName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>顯示名稱</FormLabel>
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
                <FormItem className="sm:col-span-2">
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
              name="dataScope"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>資料範圍</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="ALL">全部</option>
                      <option value="DEPARTMENT">所屬部門</option>
                      <option value="SELF">僅本人</option>
                    </Select>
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
                      <option value="DISABLED">停用</option>
                      <option value="LOCKED">鎖定</option>
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>{editing ? '重設密碼（留白則不變更）' : '初始密碼'}</FormLabel>
                  <FormControl>
                    <Input type="password" autoComplete="new-password" {...field} />
                  </FormControl>
                  <FormDescription>至少 8 個字元。新使用者首次登入時將被要求變更密碼。</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </form>
        </Form>
      </FormDialog>

      <AssignRolesDialog
        user={rolesFor}
        onClose={() => setRolesFor(null)}
        onSaved={() => {
          setRolesFor(null);
          void qc.invalidateQueries({ queryKey: ['users'] });
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="刪除使用者"
        description={`確定要刪除使用者「${deleting?.displayName ?? ''}」嗎？此動作無法復原。`}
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

function AssignRolesDialog({
  user,
  onClose,
  onSaved,
}: {
  user: User | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const open = Boolean(user);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [initialized, setInitialized] = useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: ['roles', 'all'],
    queryFn: () => rolesApi.list({ page: 1, pageSize: 100 }),
    enabled: open,
  });

  // Seed selection from the user's current roleIds when the dialog opens.
  if (open && user && initialized !== user.id && rolesQuery.data) {
    const current = new Set(
      user.roleIds ??
        rolesQuery.data.items
          .filter((r) => user.roles?.includes(r.name) || user.roles?.includes(r.code))
          .map((r) => r.id),
    );
    setSelected(current);
    setInitialized(user.id);
  }

  const mutation = useMutation({
    mutationFn: (roleIds: string[]) => usersApi.assignRoles(user!.id, roleIds),
    onSuccess: onSaved,
  });

  function toggle(role: Role) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(role.id)) next.delete(role.id);
      else next.add(role.id);
      return next;
    });
  }

  function handleClose() {
    setInitialized(null);
    setSelected(new Set());
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (!o ? handleClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>指派角色</DialogTitle>
          <DialogDescription>
            設定「{user?.displayName}」的角色。權限由所屬角色決定。
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[50vh] space-y-2 overflow-y-auto py-2">
          {rolesQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">載入角色中…</p>
          ) : (
            rolesQuery.data?.items.map((role) => (
              <label
                key={role.id}
                className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-accent"
              >
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4"
                  checked={selected.has(role.id)}
                  onChange={() => toggle(role)}
                />
                <span>
                  <span className="block text-sm font-medium">{role.name}</span>
                  {role.description ? (
                    <span className="block text-xs text-muted-foreground">{role.description}</span>
                  ) : null}
                </span>
              </label>
            ))
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={mutation.isPending}>
            取消
          </Button>
          <Button
            onClick={() => mutation.mutate(Array.from(selected))}
            disabled={mutation.isPending || rolesQuery.isLoading}
          >
            {mutation.isPending ? '儲存中…' : '儲存'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
