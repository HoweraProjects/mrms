'use client';

import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PermissionGate } from '@/components/common/PermissionGate';
import { EnumBadge, OverdueTag } from '@/components/common/StatusBadge';
import { repairDevicesApi } from '@/lib/api/repair-devices';
import { queryKeys } from '@/lib/query-keys';
import { feedback, feedbackApiError } from '@/lib/feedback';
import { formatDate, formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import {
  DEVICE_REPAIR_STATUS_LABELS,
  DEVICE_REPAIR_STATUS_TONES,
  REPAIR_METHOD_LABELS,
  labelOf,
} from '@/lib/enums';
import type { RepairCaseDevice } from '@/types/models';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children ?? '—'}</dd>
    </div>
  );
}

interface DeviceDrawerProps {
  device: RepairCaseDevice | null;
  open: boolean;
  onOpenChange(open: boolean): void;
}

/**
 * 詳細 drawer: all device fields + parts add/delete + timeline.
 * Attachments live on the dedicated detail pages ("附件見詳細頁").
 */
export function DeviceDrawer({ device, open, onOpenChange }: DeviceDrawerProps) {
  const qc = useQueryClient();
  const deviceId = device?.id ?? '';
  const [partForm, setPartForm] = useState({ name: '', quantity: '1', unitPrice: '', note: '' });

  const { data: parts } = useQuery({
    queryKey: [...queryKeys.detail('repair-case-devices', deviceId), 'parts'],
    queryFn: () => repairDevicesApi.listParts(deviceId),
    enabled: open && Boolean(deviceId),
  });

  const { data: timeline } = useQuery({
    queryKey: [...queryKeys.detail('repair-case-devices', deviceId), 'timeline'],
    queryFn: () => repairDevicesApi.timeline(deviceId),
    enabled: open && Boolean(deviceId),
  });

  const invalidateParts = () =>
    qc.invalidateQueries({ queryKey: [...queryKeys.detail('repair-case-devices', deviceId), 'parts'] });

  const addPart = useMutation({
    mutationFn: () =>
      repairDevicesApi.addPart(deviceId, {
        name: partForm.name,
        quantity: Number(partForm.quantity) || 1,
        unitPrice: partForm.unitPrice ? Number(partForm.unitPrice) : undefined,
        note: partForm.note || undefined,
      }),
    onSuccess: () => {
      feedback.success('已新增零件');
      setPartForm({ name: '', quantity: '1', unitPrice: '', note: '' });
      invalidateParts();
    },
    onError: feedbackApiError,
  });

  const removePart = useMutation({
    mutationFn: (partId: string) => repairDevicesApi.removePart(deviceId, partId),
    onSuccess: () => {
      feedback.success('已刪除零件');
      invalidateParts();
    },
    onError: feedbackApiError,
  });

  if (!device) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>
            設備 #{device.lineNo} {device.serialNumber ? `（${device.serialNumber}）` : ''}
          </SheetTitle>
          <SheetDescription className="flex items-center gap-2">
            <EnumBadge
              value={device.repairStatus}
              labels={DEVICE_REPAIR_STATUS_LABELS}
              tones={DEVICE_REPAIR_STATUS_TONES}
            />
            <OverdueTag show={device.isOverdue} />
          </SheetDescription>
        </SheetHeader>

        <section>
          <h3 className="mb-2 text-sm font-semibold">基本資料</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-md border p-4">
            <Field label="序號">{device.serialNumber || '—'}</Field>
            <Field label="產品">{device.productName || '—'}</Field>
            <Field label="維修方式">{labelOf(REPAIR_METHOD_LABELS, device.repairMethod)}</Field>
            <Field label="子狀態">{device.repairSubStatus || '—'}</Field>
            <Field label="維修人員">{device.repairEmployeeName || '—'}</Field>
            <Field label="維修工時">{device.repairHours != null ? `${formatNumber(device.repairHours)} 小時` : '—'}</Field>
            <Field label="預計完修日">{formatDate(device.estimatedCompletionDate)}</Field>
            <Field label="實際完修日">{formatDate(device.actualCompletionDate)}</Field>
            <Field label="開始維修時間">{formatDateTime(device.repairStartedAt)}</Field>
            <Field label="完修時間">{formatDateTime(device.repairCompletedAt)}</Field>
            <Field label="故障原因">{device.failureCause || '—'}</Field>
            <Field label="維修處置">{device.repairAction || '—'}</Field>
            <Field label="維修結果">{device.repairResult || '—'}</Field>
            <Field label="測試結果">{device.testResult || '—'}</Field>
            <Field label="備註">{device.note || '—'}</Field>
            <Field label="旗標">
              <span className="flex flex-wrap gap-1 text-xs">
                {device.directReplacement ? <span className="rounded bg-muted px-1.5 py-0.5">直接替換</span> : null}
                {device.spareProvided ? <span className="rounded bg-muted px-1.5 py-0.5">已借備品</span> : null}
                {device.awaitingParts ? <span className="rounded bg-muted px-1.5 py-0.5">待料</span> : null}
                {device.awaitingVendorReturn ? <span className="rounded bg-muted px-1.5 py-0.5">待廠商回件</span> : null}
                {device.returned ? <span className="rounded bg-muted px-1.5 py-0.5">已回件</span> : null}
                {!device.directReplacement &&
                !device.spareProvided &&
                !device.awaitingParts &&
                !device.awaitingVendorReturn &&
                !device.returned
                  ? '—'
                  : null}
              </span>
            </Field>
          </dl>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold">更換零件</h3>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>零件名稱</TableHead>
                  <TableHead className="w-16">數量</TableHead>
                  <TableHead className="w-24">單價</TableHead>
                  <TableHead>備註</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {(parts ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-16 text-center text-muted-foreground">
                      尚無零件紀錄
                    </TableCell>
                  </TableRow>
                ) : (
                  (parts ?? []).map((part) => (
                    <TableRow key={part.id}>
                      <TableCell>{part.name}</TableCell>
                      <TableCell>{formatNumber(part.quantity)}</TableCell>
                      <TableCell>{formatMoney(part.unitPrice)}</TableCell>
                      <TableCell>{part.note || '—'}</TableCell>
                      <TableCell>
                        <PermissionGate code={PERM.DeviceRepairEdit}>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="刪除零件"
                            onClick={() => removePart.mutate(part.id)}
                            disabled={removePart.isPending}
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </PermissionGate>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <PermissionGate code={PERM.DeviceRepairEdit}>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <Input
                placeholder="零件名稱"
                className="w-40"
                value={partForm.name}
                onChange={(e) => setPartForm((p) => ({ ...p, name: e.target.value }))}
              />
              <Input
                type="number"
                min={1}
                placeholder="數量"
                className="w-20"
                value={partForm.quantity}
                onChange={(e) => setPartForm((p) => ({ ...p, quantity: e.target.value }))}
              />
              <Input
                type="number"
                min={0}
                placeholder="單價"
                className="w-28"
                value={partForm.unitPrice}
                onChange={(e) => setPartForm((p) => ({ ...p, unitPrice: e.target.value }))}
              />
              <Input
                placeholder="備註"
                className="w-40"
                value={partForm.note}
                onChange={(e) => setPartForm((p) => ({ ...p, note: e.target.value }))}
              />
              <Button
                size="sm"
                onClick={() => addPart.mutate()}
                disabled={addPart.isPending || !partForm.name.trim()}
              >
                新增零件
              </Button>
            </div>
          </PermissionGate>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold">歷程</h3>
          {(timeline ?? []).length === 0 ? (
            <p className="rounded-md border p-4 text-sm text-muted-foreground">尚無歷程紀錄</p>
          ) : (
            <ol className="space-y-2 rounded-md border p-4">
              {(timeline ?? []).map((entry) => (
                <li key={entry.id} className="flex gap-3 text-sm">
                  <span className="w-36 shrink-0 text-muted-foreground">{formatDateTime(entry.occurredAt)}</span>
                  <span className="font-medium">{entry.action}</span>
                  <span className="text-muted-foreground">
                    {entry.description || ''}
                    {entry.actorName ? `（${entry.actorName}）` : ''}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold">附件</h3>
          <p className="rounded-md border p-4 text-sm text-muted-foreground">附件見詳細頁</p>
        </section>
      </SheetContent>
    </Sheet>
  );
}
