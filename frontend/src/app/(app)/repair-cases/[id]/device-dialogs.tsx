'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery } from '@tanstack/react-query';

import { FormDialog } from '@/components/common/FormDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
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
import { repairDevicesApi } from '@/lib/api/repair-devices';
import { outsourcingVendorsApi } from '@/lib/api/outsourcing';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback, feedbackApiError } from '@/lib/feedback';
import type { Employee, Product, RepairCaseDevice } from '@/types/models';

interface DeviceDialogProps {
  device: RepairCaseDevice;
  open: boolean;
  onOpenChange(open: boolean): void;
  onSuccess(): void;
}

function deviceLabel(device: RepairCaseDevice): string {
  return device.serialNumber ? `#${device.lineNo}（${device.serialNumber}）` : `#${device.lineNo}`;
}

function RootError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-sm text-destructive sm:col-span-2">{message}</p>;
}

// ---------------------------------------------------------------------------
// 編輯設備列 (PUT /repair-case-devices/{id})
// ---------------------------------------------------------------------------

const editSchema = z.object({
  serialNumber: z.string().max(100).optional().or(z.literal('')),
  productId: z.string().optional().or(z.literal('')),
  estimatedCompletionDate: z.string().optional().or(z.literal('')),
  repairEmployeeId: z.string().optional().or(z.literal('')),
  note: z.string().max(500).optional().or(z.literal('')),
});
type EditValues = z.infer<typeof editSchema>;

export function EditDeviceDialog({
  device,
  open,
  onOpenChange,
  onSuccess,
  products,
  employees,
}: DeviceDialogProps & { products: Product[]; employees: Employee[] }) {
  const form = useForm<EditValues>({ resolver: zodResolver(editSchema) });

  useEffect(() => {
    if (open) {
      form.reset({
        serialNumber: device.serialNumber ?? '',
        productId: device.productId ?? '',
        estimatedCompletionDate: device.estimatedCompletionDate?.slice(0, 10) ?? '',
        repairEmployeeId: device.repairEmployeeId ?? '',
        note: device.note ?? '',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, device.id]);

  const mutation = useMutation({
    mutationFn: (values: EditValues) =>
      repairDevicesApi.update(device.id, {
        serialNumber: values.serialNumber || undefined,
        productId: values.productId || undefined,
        estimatedCompletionDate: values.estimatedCompletionDate || undefined,
        repairEmployeeId: values.repairEmployeeId || undefined,
        note: values.note || undefined,
        version: device.version,
      }),
    onSuccess: () => {
      feedback.success(`已更新設備 ${deviceLabel(device)}`);
      onOpenChange(false);
      onSuccess();
    },
  });

  async function onSubmit(values: EditValues) {
    try {
      await mutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`編輯設備 ${deviceLabel(device)}`}
      formId="device-edit-form"
      submitting={mutation.isPending}
    >
      <Form {...form}>
        <form id="device-edit-form" onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                    <option value="">未指定</option>
                    {products.map((p) => (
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
            name="estimatedCompletionDate"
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
            control={form.control}
            name="repairEmployeeId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>維修人員</FormLabel>
                <FormControl>
                  <Select {...field}>
                    <option value="">未指定</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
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
          <RootError message={form.formState.errors.root?.message} />
        </form>
      </Form>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// 完修 (POST {id}/complete)
// ---------------------------------------------------------------------------

const completeSchema = z.object({
  actualCompletionDate: z.string().min(1, '請輸入實際完修日'),
  repairEmployeeId: z.string().min(1, '請選擇維修人員'),
  failureCause: z.string().min(1, '請輸入故障原因'),
  repairAction: z.string().min(1, '請輸入維修處置'),
  repairResult: z.string().min(1, '請輸入維修結果'),
  testResult: z.string().min(1, '請輸入測試結果'),
  repairHours: z.string().optional().or(z.literal('')),
});
type CompleteValues = z.infer<typeof completeSchema>;

export function CompleteDeviceDialog({
  device,
  open,
  onOpenChange,
  onSuccess,
  employees,
}: DeviceDialogProps & { employees: Employee[] }) {
  const form = useForm<CompleteValues>({ resolver: zodResolver(completeSchema) });

  useEffect(() => {
    if (open) {
      form.reset({
        actualCompletionDate: new Date().toISOString().slice(0, 10),
        repairEmployeeId: device.repairEmployeeId ?? '',
        failureCause: device.failureCause ?? '',
        repairAction: device.repairAction ?? '',
        repairResult: device.repairResult ?? '',
        testResult: device.testResult ?? '',
        repairHours: device.repairHours != null ? String(device.repairHours) : '',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, device.id]);

  const mutation = useMutation({
    mutationFn: (values: CompleteValues) =>
      repairDevicesApi.complete(device.id, {
        actualCompletionDate: values.actualCompletionDate,
        repairEmployeeId: values.repairEmployeeId,
        failureCause: values.failureCause,
        repairAction: values.repairAction,
        repairResult: values.repairResult,
        testResult: values.testResult,
        repairHours: values.repairHours ? Number(values.repairHours) : undefined,
      }),
    onSuccess: () => {
      feedback.success(`設備 ${deviceLabel(device)} 已完修`);
      onOpenChange(false);
      onSuccess();
    },
  });

  async function onSubmit(values: CompleteValues) {
    try {
      await mutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`完修登錄 ${deviceLabel(device)}`}
      formId="device-complete-form"
      submitLabel="完修"
      submitting={mutation.isPending}
    >
      <Form {...form}>
        <form id="device-complete-form" onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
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
            control={form.control}
            name="repairEmployeeId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>維修人員</FormLabel>
                <FormControl>
                  <Select {...field}>
                    <option value="">請選擇人員…</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name}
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
            name="failureCause"
            render={({ field }) => (
              <FormItem>
                <FormLabel>故障原因</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="repairAction"
            render={({ field }) => (
              <FormItem>
                <FormLabel>維修處置</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="repairResult"
            render={({ field }) => (
              <FormItem>
                <FormLabel>維修結果</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="testResult"
            render={({ field }) => (
              <FormItem>
                <FormLabel>測試結果</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="repairHours"
            render={({ field }) => (
              <FormItem>
                <FormLabel>維修工時（小時）</FormLabel>
                <FormControl>
                  <Input type="number" min={0} step="0.5" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <RootError message={form.formState.errors.root?.message} />
        </form>
      </Form>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// 委外 (POST {id}/outsource)
// ---------------------------------------------------------------------------

const outsourceSchema = z.object({
  vendorId: z.string().min(1, '請選擇委外廠商'),
  outsourcingDate: z.string().optional().or(z.literal('')),
  expectedShipDate: z.string().optional().or(z.literal('')),
  expectedCompletionDate: z.string().optional().or(z.literal('')),
  cost: z.string().optional().or(z.literal('')),
  logisticsMethod: z.string().max(100).optional().or(z.literal('')),
  trackingNo: z.string().max(100).optional().or(z.literal('')),
  faultDescription: z.string().max(500).optional().or(z.literal('')),
  note: z.string().max(500).optional().or(z.literal('')),
  sendImmediately: z.boolean(),
});
type OutsourceValues = z.infer<typeof outsourceSchema>;

export function OutsourceDeviceDialog({ device, open, onOpenChange, onSuccess }: DeviceDialogProps) {
  const form = useForm<OutsourceValues>({ resolver: zodResolver(outsourceSchema) });

  const { data: vendors } = useQuery({
    queryKey: queryKeys.list('outsourcing-vendors', { page: 1, pageSize: 200 }),
    queryFn: () => outsourcingVendorsApi.list({ page: 1, pageSize: 200 }),
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      form.reset({
        vendorId: '',
        outsourcingDate: new Date().toISOString().slice(0, 10),
        expectedShipDate: '',
        expectedCompletionDate: '',
        cost: '',
        logisticsMethod: '',
        trackingNo: '',
        faultDescription: device.failureCause ?? '',
        note: '',
        sendImmediately: false,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, device.id]);

  const mutation = useMutation({
    mutationFn: (values: OutsourceValues) =>
      repairDevicesApi.outsource(device.id, {
        vendorId: values.vendorId,
        outsourcingDate: values.outsourcingDate || undefined,
        expectedShipDate: values.expectedShipDate || undefined,
        expectedCompletionDate: values.expectedCompletionDate || undefined,
        cost: values.cost ? Number(values.cost) : undefined,
        logisticsMethod: values.logisticsMethod || undefined,
        trackingNo: values.trackingNo || undefined,
        faultDescription: values.faultDescription || undefined,
        note: values.note || undefined,
        sendImmediately: values.sendImmediately,
      }),
    onSuccess: () => {
      feedback.success(`設備 ${deviceLabel(device)} 已建立委外單`);
      onOpenChange(false);
      onSuccess();
    },
  });

  async function onSubmit(values: OutsourceValues) {
    try {
      await mutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`委外送修 ${deviceLabel(device)}`}
      formId="device-outsource-form"
      submitLabel="建立委外單"
      submitting={mutation.isPending}
    >
      <Form {...form}>
        <form id="device-outsource-form" onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="vendorId"
            render={({ field }) => (
              <FormItem className="sm:col-span-2">
                <FormLabel>委外廠商</FormLabel>
                <FormControl>
                  <Select autoFocus {...field}>
                    <option value="">請選擇廠商…</option>
                    {(vendors?.items ?? []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.code} — {v.name}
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
            control={form.control}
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
            control={form.control}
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
            control={form.control}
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
            control={form.control}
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
            control={form.control}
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
            control={form.control}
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
          <FormField
            control={form.control}
            name="sendImmediately"
            render={({ field }) => (
              <FormItem className="sm:col-span-2">
                <FormControl>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={field.value}
                      onChange={(e) => field.onChange(e.target.checked)}
                    />
                    立即送出（建立後直接進入「已送出」）
                  </label>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <RootError message={form.formState.errors.root?.message} />
        </form>
      </Form>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// 直接替換 (POST {id}/replace) — high-risk, chained confirm
// ---------------------------------------------------------------------------

const replaceSchema = z.object({
  replacementSerialNumber: z.string().min(1, '請輸入替換設備序號'),
  reason: z.string().max(500).optional().or(z.literal('')),
});
type ReplaceValues = z.infer<typeof replaceSchema>;

export function ReplaceDeviceDialog({ device, open, onOpenChange, onSuccess }: DeviceDialogProps) {
  const form = useForm<ReplaceValues>({ resolver: zodResolver(replaceSchema) });
  const [pending, setPending] = useState<ReplaceValues | null>(null);

  useEffect(() => {
    if (open) form.reset({ replacementSerialNumber: '', reason: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, device.id]);

  const mutation = useMutation({
    mutationFn: (values: ReplaceValues) =>
      repairDevicesApi.replace(device.id, {
        replacementSerialNumber: values.replacementSerialNumber,
        reason: values.reason || undefined,
      }),
    onSuccess: () => {
      feedback.success(`設備 ${deviceLabel(device)} 已直接替換`);
      setPending(null);
      onOpenChange(false);
      onSuccess();
    },
  });

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        title={`直接替換 ${deviceLabel(device)}`}
        description="以替換設備直接出貨給客戶，原設備轉入備品／報廢流程。"
        formId="device-replace-form"
        submitLabel="直接替換"
        submitVariant="destructive"
        submitting={mutation.isPending}
      >
        <Form {...form}>
          <form
            id="device-replace-form"
            onSubmit={form.handleSubmit((values) => setPending(values))}
            className="grid grid-cols-1 gap-4"
          >
            <FormField
              control={form.control}
              name="replacementSerialNumber"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>替換設備序號</FormLabel>
                  <FormControl>
                    <Input autoFocus {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>替換原因</FormLabel>
                  <FormControl>
                    <Textarea rows={2} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <RootError message={form.formState.errors.root?.message} />
          </form>
        </Form>
      </FormDialog>

      <ConfirmDialog
        open={Boolean(pending)}
        onOpenChange={(next) => (!next ? setPending(null) : undefined)}
        title="確認直接替換"
        description={`確定要以序號「${pending?.replacementSerialNumber ?? ''}」直接替換設備 ${deviceLabel(device)} 嗎？此為高風險操作。`}
        confirmLabel="確認替換"
        variant="destructive"
        onConfirm={async () => {
          if (!pending) return;
          try {
            await mutation.mutateAsync(pending);
          } catch (err) {
            feedbackApiError(err);
            setPending(null);
          }
        }}
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// 借出備品 (POST {id}/loan-spare)
// ---------------------------------------------------------------------------

const loanSchema = z.object({
  spareSerialNumber: z.string().min(1, '請輸入備品序號'),
  dueDate: z.string().optional().or(z.literal('')),
  note: z.string().max(500).optional().or(z.literal('')),
});
type LoanValues = z.infer<typeof loanSchema>;

export function LoanSpareDialog({ device, open, onOpenChange, onSuccess }: DeviceDialogProps) {
  const form = useForm<LoanValues>({ resolver: zodResolver(loanSchema) });

  useEffect(() => {
    if (open) form.reset({ spareSerialNumber: '', dueDate: '', note: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, device.id]);

  const mutation = useMutation({
    mutationFn: (values: LoanValues) =>
      repairDevicesApi.loanSpare(device.id, {
        spareSerialNumber: values.spareSerialNumber,
        dueDate: values.dueDate || undefined,
        note: values.note || undefined,
      }),
    onSuccess: () => {
      feedback.success(`設備 ${deviceLabel(device)} 已借出備品`);
      onOpenChange(false);
      onSuccess();
    },
  });

  async function onSubmit(values: LoanValues) {
    try {
      await mutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`借出備品 ${deviceLabel(device)}`}
      formId="device-loan-form"
      submitLabel="借出"
      submitting={mutation.isPending}
    >
      <Form {...form}>
        <form id="device-loan-form" onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4">
          <FormField
            control={form.control}
            name="spareSerialNumber"
            render={({ field }) => (
              <FormItem>
                <FormLabel>備品序號</FormLabel>
                <FormControl>
                  <Input autoFocus {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="dueDate"
            render={({ field }) => (
              <FormItem>
                <FormLabel>預計歸還日</FormLabel>
                <FormControl>
                  <Input type="date" {...field} />
                </FormControl>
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
          <RootError message={form.formState.errors.root?.message} />
        </form>
      </Form>
    </FormDialog>
  );
}

// ---------------------------------------------------------------------------
// 取消設備 (POST {id}/cancel) — high-risk
// ---------------------------------------------------------------------------

const cancelSchema = z.object({
  reason: z.string().min(1, '請輸入取消原因').max(500),
});
type CancelValues = z.infer<typeof cancelSchema>;

export function CancelDeviceDialog({ device, open, onOpenChange, onSuccess }: DeviceDialogProps) {
  const form = useForm<CancelValues>({ resolver: zodResolver(cancelSchema) });

  useEffect(() => {
    if (open) form.reset({ reason: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, device.id]);

  const mutation = useMutation({
    mutationFn: (values: CancelValues) => repairDevicesApi.cancel(device.id, values),
    onSuccess: () => {
      feedback.success(`設備 ${deviceLabel(device)} 已取消`);
      onOpenChange(false);
      onSuccess();
    },
  });

  async function onSubmit(values: CancelValues) {
    try {
      await mutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`取消設備 ${deviceLabel(device)}`}
      description="取消後此設備列不再進行維修，此動作無法復原。"
      formId="device-cancel-form"
      submitLabel="取消設備"
      submitVariant="destructive"
      submitting={mutation.isPending}
    >
      <Form {...form}>
        <form id="device-cancel-form" onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4">
          <FormField
            control={form.control}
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
          <RootError message={form.formState.errors.root?.message} />
        </form>
      </Form>
    </FormDialog>
  );
}
