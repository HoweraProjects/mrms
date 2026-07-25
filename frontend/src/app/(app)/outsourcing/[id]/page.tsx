'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil, Send } from 'lucide-react';

import { PageHeader } from '@/components/common/PageHeader';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { FormDialog } from '@/components/common/FormDialog';
import { EnumBadge, OverdueTag } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { outsourcingOrdersApi } from '@/lib/api/outsourcing';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback, feedbackApiError } from '@/lib/feedback';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import { OUTSOURCING_STATUS_LABELS, OUTSOURCING_STATUS_TONES } from '@/lib/enums';
import type { OutsourcingOrder } from '@/types/models';

const RESOURCE = 'outsourcing-orders';

const editSchema = z.object({
  outsourcingDate: z.string().optional().or(z.literal('')),
  expectedShipDate: z.string().optional().or(z.literal('')),
  expectedCompletionDate: z.string().optional().or(z.literal('')),
  cost: z.string().optional().or(z.literal('')),
  logisticsMethod: z.string().max(100).optional().or(z.literal('')),
  trackingNo: z.string().max(100).optional().or(z.literal('')),
  faultDescription: z.string().max(500).optional().or(z.literal('')),
  note: z.string().max(500).optional().or(z.literal('')),
});
type EditValues = z.infer<typeof editSchema>;

const progressSchema = z.object({
  status: z.string().min(1, '請選擇進度'),
  note: z.string().max(500).optional().or(z.literal('')),
});
type ProgressValues = z.infer<typeof progressSchema>;

const receiveSchema = z.object({
  actualCompletionDate: z.string().optional().or(z.literal('')),
  cost: z.string().optional().or(z.literal('')),
  vendorResult: z.string().max(500).optional().or(z.literal('')),
  acceptAsCompleted: z.boolean(),
});
type ReceiveValues = z.infer<typeof receiveSchema>;

const cancelSchema = z.object({
  reason: z.string().min(1, '請輸入取消原因').max(500),
});
type CancelValues = z.infer<typeof cancelSchema>;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children ?? '—'}</dd>
    </div>
  );
}

export default function OutsourcingDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;
  const router = useRouter();
  const qc = useQueryClient();

  const { data: order, isLoading } = useQuery({
    queryKey: queryKeys.detail(RESOURCE, orderId),
    queryFn: () => outsourcingOrdersApi.get(orderId),
    enabled: Boolean(orderId),
  });

  function invalidate() {
    qc.invalidateQueries({ queryKey: [RESOURCE] });
    qc.invalidateQueries({ queryKey: ['repair-cases'] });
    qc.invalidateQueries({ queryKey: ['repair-case-devices'] });
  }

  const [dialog, setDialog] = useState<'edit' | 'send' | 'progress' | 'receive' | 'cancel' | null>(null);

  const editForm = useForm<EditValues>({ resolver: zodResolver(editSchema) });
  const progressForm = useForm<ProgressValues>({
    resolver: zodResolver(progressSchema),
    defaultValues: { status: '', note: '' },
  });
  const receiveForm = useForm<ReceiveValues>({ resolver: zodResolver(receiveSchema) });
  const cancelForm = useForm<CancelValues>({
    resolver: zodResolver(cancelSchema),
    defaultValues: { reason: '' },
  });

  const editMutation = useMutation({
    mutationFn: (values: EditValues) =>
      outsourcingOrdersApi.update(orderId, {
        outsourcingDate: values.outsourcingDate || undefined,
        expectedShipDate: values.expectedShipDate || undefined,
        expectedCompletionDate: values.expectedCompletionDate || undefined,
        cost: values.cost ? Number(values.cost) : undefined,
        logisticsMethod: values.logisticsMethod || undefined,
        trackingNo: values.trackingNo || undefined,
        faultDescription: values.faultDescription || undefined,
        note: values.note || undefined,
        version: order?.version ?? 0,
      }),
    onSuccess: () => {
      feedback.success('委外單已更新');
      setDialog(null);
      invalidate();
    },
  });

  const sendMutation = useMutation({
    mutationFn: () => outsourcingOrdersApi.send(orderId),
    onSuccess: () => {
      feedback.success('委外單已送出');
      invalidate();
    },
    onError: feedbackApiError,
  });

  const progressMutation = useMutation({
    mutationFn: (values: ProgressValues) =>
      outsourcingOrdersApi.progress(orderId, {
        status: values.status,
        note: values.note || undefined,
      }),
    onSuccess: () => {
      feedback.success('已更新進度');
      setDialog(null);
      invalidate();
    },
  });

  const receiveMutation = useMutation({
    mutationFn: (values: ReceiveValues) =>
      outsourcingOrdersApi.receive(orderId, {
        actualCompletionDate: values.actualCompletionDate || undefined,
        cost: values.cost ? Number(values.cost) : undefined,
        vendorResult: values.vendorResult || undefined,
        acceptAsCompleted: values.acceptAsCompleted,
      }),
    onSuccess: () => {
      feedback.success('已登錄回件');
      setDialog(null);
      invalidate();
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (values: CancelValues) => outsourcingOrdersApi.cancel(orderId, values),
    onSuccess: () => {
      feedback.success('委外單已取消');
      setDialog(null);
      invalidate();
    },
  });

  if (isLoading || !order) {
    return (
      <RequirePermission code={PERM.OutsourcingView}>
        <p className="py-16 text-center text-sm text-muted-foreground">
          {isLoading ? '載入中…' : '找不到此委外單'}
        </p>
      </RequirePermission>
    );
  }

  const o: OutsourcingOrder = order;
  const isDraft = o.status === 'Draft';
  const inProgress = ['Sent', 'VendorRepairing', 'WaitingReturn'].includes(o.status);
  const cancellable = !['Returned', 'Completed', 'Cancelled'].includes(o.status);

  return (
    <RequirePermission code={PERM.OutsourcingView}>
      <PageHeader
        title={`委外單 ${o.outsourcingNo}`}
        description="委外維修單"
        actions={
          <>
            <Button variant="ghost" onClick={() => router.push('/outsourcing')}>
              <ArrowLeft className="h-4 w-4" />
              返回列表
            </Button>
            {isDraft ? (
              <PermissionGate code={PERM.OutsourcingEdit}>
                <Button
                  variant="outline"
                  onClick={() => {
                    editForm.reset({
                      outsourcingDate: o.outsourcingDate?.slice(0, 10) ?? '',
                      expectedShipDate: o.expectedShipDate?.slice(0, 10) ?? '',
                      expectedCompletionDate: o.expectedCompletionDate?.slice(0, 10) ?? '',
                      cost: o.cost != null ? String(o.cost) : '',
                      logisticsMethod: o.logisticsMethod ?? '',
                      trackingNo: o.trackingNo ?? '',
                      faultDescription: o.faultDescription ?? '',
                      note: o.note ?? '',
                    });
                    setDialog('edit');
                  }}
                >
                  <Pencil className="h-4 w-4" />
                  編輯
                </Button>
              </PermissionGate>
            ) : null}
            {isDraft ? (
              <PermissionGate code={PERM.OutsourcingSubmit}>
                <Button onClick={() => setDialog('send')} disabled={sendMutation.isPending}>
                  <Send className="h-4 w-4" />
                  送出
                </Button>
              </PermissionGate>
            ) : null}
            {['Sent', 'VendorRepairing'].includes(o.status) ? (
              <PermissionGate code={PERM.OutsourcingEdit}>
                <Button
                  variant="outline"
                  onClick={() => {
                    progressForm.reset({ status: '', note: '' });
                    setDialog('progress');
                  }}
                >
                  進度
                </Button>
              </PermissionGate>
            ) : null}
            {inProgress ? (
              <PermissionGate code={PERM.OutsourcingEdit}>
                <Button
                  onClick={() => {
                    receiveForm.reset({
                      actualCompletionDate: new Date().toISOString().slice(0, 10),
                      cost: o.cost != null ? String(o.cost) : '',
                      vendorResult: o.vendorResult ?? '',
                      acceptAsCompleted: false,
                    });
                    setDialog('receive');
                  }}
                >
                  回件
                </Button>
              </PermissionGate>
            ) : null}
            {cancellable ? (
              <PermissionGate code={PERM.OutsourcingEdit}>
                <Button
                  variant="destructive"
                  onClick={() => {
                    cancelForm.reset({ reason: '' });
                    setDialog('cancel');
                  }}
                >
                  取消
                </Button>
              </PermissionGate>
            ) : null}
          </>
        }
      />

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* ---- Vendor snapshot ---- */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">廠商快照</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
              <Field label="廠商名稱">{o.vendorName || '—'}</Field>
              <Field label="聯絡人">{o.vendorContact || '—'}</Field>
              <Field label="電話">{o.vendorPhone || '—'}</Field>
              <Field label="地址">{o.vendorAddress || '—'}</Field>
            </dl>
          </CardContent>
        </Card>

        {/* ---- Order info ---- */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-base">委外資訊</CardTitle>
            <div className="flex items-center gap-1">
              <EnumBadge value={o.status} labels={OUTSOURCING_STATUS_LABELS} tones={OUTSOURCING_STATUS_TONES} />
              <OverdueTag show={o.isOverdue} />
            </div>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
              <Field label="送修單號">
                {o.repairCaseId ? (
                  <Link href={`/repair-cases/${o.repairCaseId}`} className="font-medium text-primary hover:underline">
                    {o.repairReceiptNo || '查看案件'}
                  </Link>
                ) : (
                  o.repairReceiptNo || '—'
                )}
              </Field>
              <Field label="設備序號">{o.deviceSerial || '—'}</Field>
              <Field label="委外日期">{formatDate(o.outsourcingDate)}</Field>
              <Field label="預計出貨日">{formatDate(o.expectedShipDate)}</Field>
              <Field label="預計完修日">{formatDate(o.expectedCompletionDate)}</Field>
              <Field label="實際完修日">{formatDate(o.actualCompletionDate)}</Field>
              <Field label="費用">{formatMoney(o.cost)}</Field>
              <Field label="物流方式">{o.logisticsMethod || '—'}</Field>
              <Field label="追蹤單號">{o.trackingNo || '—'}</Field>
              <Field label="送出時間">{formatDateTime(o.sentAt)}</Field>
              <Field label="回件時間">{formatDateTime(o.returnedAt)}</Field>
            </dl>
            <dl className="mt-3 space-y-3 border-t pt-3">
              <Field label="故障描述">{o.faultDescription || '—'}</Field>
              <Field label="廠商處理結果">{o.vendorResult || '—'}</Field>
              <Field label="備註">{o.note || '—'}</Field>
            </dl>
          </CardContent>
        </Card>
      </div>

      {/* ---- Dialogs ---- */}
      <FormDialog
        open={dialog === 'edit'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="編輯委外單"
        formId="outsourcing-edit-form"
        submitting={editMutation.isPending}
      >
        <Form {...editForm}>
          <form
            id="outsourcing-edit-form"
            onSubmit={editForm.handleSubmit(async (values) => {
              try {
                await editMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(editForm, err);
              }
            })}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <FormField
              control={editForm.control}
              name="outsourcingDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>委外日期</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
              name="expectedShipDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>預計出貨日</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
              name="expectedCompletionDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>預計完修日</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
              name="cost"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>費用</FormLabel>
                  <FormControl>
                    <Input type="number" min={0} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
              name="logisticsMethod"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>物流方式</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
              name="trackingNo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>追蹤單號</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
              name="faultDescription"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>故障描述</FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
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
            {editForm.formState.errors.root ? (
              <p className="text-sm text-destructive sm:col-span-2">{editForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      <ConfirmDialog
        open={dialog === 'send'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="送出委外單"
        description={`確定要將委外單「${o.outsourcingNo}」送出給「${o.vendorName ?? ''}」嗎？`}
        confirmLabel="送出"
        onConfirm={async () => {
          // Errors surface via the mutation's onError toast.
          await sendMutation.mutateAsync().catch(() => undefined);
          setDialog(null);
        }}
      />

      <FormDialog
        open={dialog === 'progress'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="更新進度"
        formId="outsourcing-progress-form"
        submitLabel="更新"
        submitting={progressMutation.isPending}
      >
        <Form {...progressForm}>
          <form
            id="outsourcing-progress-form"
            onSubmit={progressForm.handleSubmit(async (values) => {
              try {
                await progressMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(progressForm, err);
              }
            })}
            className="grid grid-cols-1 gap-4"
          >
            <FormField
              control={progressForm.control}
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>進度</FormLabel>
                  <FormControl>
                    <Select autoFocus {...field}>
                      <option value="">請選擇進度…</option>
                      <option value="VendorRepairing">廠商維修中</option>
                      <option value="WaitingReturn">待回件</option>
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={progressForm.control}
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
            {progressForm.formState.errors.root ? (
              <p className="text-sm text-destructive">{progressForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      <FormDialog
        open={dialog === 'receive'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="回件登錄"
        formId="outsourcing-receive-form"
        submitLabel="回件"
        submitting={receiveMutation.isPending}
      >
        <Form {...receiveForm}>
          <form
            id="outsourcing-receive-form"
            onSubmit={receiveForm.handleSubmit(async (values) => {
              try {
                await receiveMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(receiveForm, err);
              }
            })}
            className="grid grid-cols-1 gap-4"
          >
            <FormField
              control={receiveForm.control}
              name="actualCompletionDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>實際完修日</FormLabel>
                  <FormControl>
                    <Input type="date" autoFocus {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={receiveForm.control}
              name="cost"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>費用</FormLabel>
                  <FormControl>
                    <Input type="number" min={0} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={receiveForm.control}
              name="vendorResult"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>廠商處理結果</FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={receiveForm.control}
              name="acceptAsCompleted"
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
                      回件即驗收完成（設備轉為已完成）
                    </label>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {receiveForm.formState.errors.root ? (
              <p className="text-sm text-destructive">{receiveForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      <FormDialog
        open={dialog === 'cancel'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="取消委外單"
        description="取消後此委外單不再進行，此動作無法復原。"
        formId="outsourcing-cancel-form"
        submitLabel="取消委外單"
        submitVariant="destructive"
        submitting={cancelMutation.isPending}
      >
        <Form {...cancelForm}>
          <form
            id="outsourcing-cancel-form"
            onSubmit={cancelForm.handleSubmit(async (values) => {
              try {
                await cancelMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(cancelForm, err);
              }
            })}
            className="grid grid-cols-1 gap-4"
          >
            <FormField
              control={cancelForm.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>取消原因</FormLabel>
                  <FormControl>
                    <Textarea rows={3} autoFocus {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {cancelForm.formState.errors.root ? (
              <p className="text-sm text-destructive">{cancelForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>
    </RequirePermission>
  );
}
