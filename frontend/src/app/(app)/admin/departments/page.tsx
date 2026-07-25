'use client';

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Plus } from 'lucide-react';

import { PageHeader } from '@/components/common/PageHeader';
import { FormDialog } from '@/components/common/FormDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RowActions } from '@/components/common/RowActions';
import { RequirePermission } from '@/components/common/RequirePermission';
import { ActiveStatusBadge } from '@/components/common/StatusBadge';
import { PermissionGate } from '@/components/common/PermissionGate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Card } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { useResourceMutations } from '@/hooks/useCrud';
import { departmentsApi } from '@/lib/api/resources';
import { applyServerErrors } from '@/lib/form-errors';
import { PERM } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type { Department } from '@/types/models';

const schema = z.object({
  code: z.string().min(1, '請輸入部門代碼').max(50),
  name: z.string().min(1, '請輸入部門名稱').max(100),
  parentId: z.string().optional().or(z.literal('')),
  managerName: z.string().max(100).optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});
type FormValues = z.infer<typeof schema>;

const EMPTY: FormValues = { code: '', name: '', parentId: '', managerName: '', status: 'ACTIVE' };
const FORM_ID = 'department-form';

interface TreeNode extends Department {
  depth: number;
}

/** Flatten a parent/child list into depth-annotated rows. */
function buildTree(items: Department[]): TreeNode[] {
  const byParent = new Map<string, Department[]>();
  for (const item of items) {
    const key = item.parentId ?? '__root__';
    const list = byParent.get(key) ?? [];
    list.push(item);
    byParent.set(key, list);
  }
  const result: TreeNode[] = [];
  const walk = (parentKey: string, depth: number) => {
    const children = (byParent.get(parentKey) ?? []).sort((a, b) => a.code.localeCompare(b.code));
    for (const child of children) {
      result.push({ ...child, depth });
      walk(child.id, depth + 1);
    }
  };
  walk('__root__', 0);
  // Include any orphans (parentId points outside the set) at root level.
  const seen = new Set(result.map((r) => r.id));
  for (const item of items) {
    if (!seen.has(item.id)) result.push({ ...item, depth: 0 });
  }
  return result;
}

export default function DepartmentsPage() {
  const query = useQuery({
    queryKey: ['departments', 'tree'],
    queryFn: () => departmentsApi.list({ page: 1, pageSize: 200 }),
  });
  const { create, update, remove } = useResourceMutations('departments', departmentsApi);

  const [editing, setEditing] = useState<Department | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState<Department | null>(null);

  const items = query.data?.items ?? [];
  const tree = useMemo(() => buildTree(items), [items]);

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  function openCreate() {
    setEditing(null);
    form.reset(EMPTY);
    setDialogOpen(true);
  }

  function openEdit(dept: Department) {
    setEditing(dept);
    form.reset({
      code: dept.code,
      name: dept.name,
      parentId: dept.parentId ?? '',
      managerName: dept.managerName ?? '',
      status: dept.status,
    });
    setDialogOpen(true);
  }

  async function onSubmit(values: FormValues) {
    const payload = { ...values, parentId: values.parentId || null };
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

  const submitting = create.isPending || update.isPending;

  // Parent options exclude the department being edited (no self-parenting).
  const parentOptions = items.filter((d) => d.id !== editing?.id);

  return (
    <RequirePermission code={PERM.PermissionView}>
      <PageHeader
        title="部門管理"
        description="組織部門階層"
        actions={
          <PermissionGate code={PERM.PermissionCreate}>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新增部門
            </Button>
          </PermissionGate>
        }
      />

      <Card className="divide-y">
        <div className="grid grid-cols-12 gap-2 px-4 py-3 text-sm font-medium text-muted-foreground">
          <div className="col-span-5">部門</div>
          <div className="col-span-3">代碼</div>
          <div className="col-span-2">主管</div>
          <div className="col-span-1">狀態</div>
          <div className="col-span-1 text-right">操作</div>
        </div>
        {query.isLoading ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">載入中…</div>
        ) : tree.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-muted-foreground">尚無部門資料</div>
        ) : (
          tree.map((node) => (
            <div key={node.id} className="grid grid-cols-12 items-center gap-2 px-4 py-3 text-sm">
              <div className="col-span-5 flex items-center" style={{ paddingLeft: node.depth * 20 }}>
                {node.depth > 0 ? (
                  <ChevronRight className="mr-1 h-3.5 w-3.5 text-muted-foreground" />
                ) : null}
                <span className={cn(node.depth === 0 && 'font-medium')}>{node.name}</span>
              </div>
              <div className="col-span-3 text-muted-foreground">{node.code}</div>
              <div className="col-span-2 text-muted-foreground">{node.managerName || '—'}</div>
              <div className="col-span-1">
                <ActiveStatusBadge status={node.status} />
              </div>
              <div className="col-span-1 flex justify-end">
                <RowActions
                  onEdit={() => openEdit(node)}
                  onDelete={() => setDeleting(node)}
                  editPermission={PERM.PermissionEdit}
                  deletePermission={PERM.PermissionDelete}
                />
              </div>
            </div>
          ))
        )}
      </Card>

      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? '編輯部門' : '新增部門'}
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
                  <FormLabel>部門代碼</FormLabel>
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
                  <FormLabel>部門名稱</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="parentId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>上層部門</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="">（無，為最上層）</option>
                      {parentOptions.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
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
              name="managerName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>部門主管</FormLabel>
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
        title="刪除部門"
        description={`確定要刪除部門「${deleting?.name ?? ''}」嗎？此動作無法復原。`}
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
