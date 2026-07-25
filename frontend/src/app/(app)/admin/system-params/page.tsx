'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';

import { PageHeader } from '@/components/common/PageHeader';
import { FormDialog } from '@/components/common/FormDialog';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { systemParamsApi } from '@/lib/api/system-params';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback } from '@/lib/feedback';
import { PERM } from '@/lib/permissions';
import type { SystemParam } from '@/types/models';

const RESOURCE = 'system-params';

const schema = z.object({
  value: z.string().min(1, '請輸入參數值').max(2000),
});
type FormValues = z.infer<typeof schema>;

const FORM_ID = 'system-param-form';

export default function SystemParamsPage() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<SystemParam | null>(null);

  const { data: params, isLoading } = useQuery({
    queryKey: [RESOURCE, 'list'],
    queryFn: () => systemParamsApi.list(),
  });

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { value: '' } });

  const updateMutation = useMutation({
    mutationFn: ({ key, value }: { key: string; value: string }) =>
      systemParamsApi.update(key, value),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [RESOURCE] });
      feedback.success('系統參數已更新');
      setEditing(null);
    },
  });

  function openEdit(param: SystemParam) {
    setEditing(param);
    form.reset({ value: param.value });
  }

  async function onSubmit(values: FormValues) {
    if (!editing) return;
    try {
      await updateMutation.mutateAsync({ key: editing.key, value: values.value });
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  return (
    <RequirePermission code={PERM.PermissionView}>
      <PageHeader title="系統參數" description="系統層級設定值（修改立即生效）" />

      <div className="mt-4 rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>參數鍵</TableHead>
              <TableHead>參數值</TableHead>
              <TableHead>說明</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  載入中…
                </TableCell>
              </TableRow>
            ) : (params ?? []).length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                  沒有資料
                </TableCell>
              </TableRow>
            ) : (
              (params ?? []).map((param) => (
                <TableRow key={param.key}>
                  <TableCell className="font-mono text-sm font-medium">{param.key}</TableCell>
                  <TableCell className="max-w-64 truncate">{param.value}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {param.description || '—'}
                  </TableCell>
                  <TableCell>
                    <PermissionGate code={PERM.PermissionEdit}>
                      <Button variant="ghost" size="sm" onClick={() => openEdit(param)}>
                        <Pencil className="h-4 w-4" />
                        編輯
                      </Button>
                    </PermissionGate>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <FormDialog
        open={Boolean(editing)}
        onOpenChange={(open) => (!open ? setEditing(null) : undefined)}
        title={`編輯參數 — ${editing?.key ?? ''}`}
        description={editing?.description ?? undefined}
        formId={FORM_ID}
        submitting={updateMutation.isPending}
      >
        <Form {...form}>
          <form
            id={FORM_ID}
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid grid-cols-1 gap-4"
          >
            <FormField
              control={form.control}
              name="value"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>參數值</FormLabel>
                  <FormControl>
                    <Textarea rows={3} autoFocus {...field} />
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
