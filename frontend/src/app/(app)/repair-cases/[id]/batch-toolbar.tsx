'use client';

import { useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';
import type { DeviceBatchField } from '@/lib/api/repair-devices';
import {
  DEVICE_REPAIR_STATUS_LABELS,
  REPAIR_METHOD_LABELS,
  type DeviceRepairStatus,
  type RepairMethod,
} from '@/lib/enums';
import { feedback } from '@/lib/feedback';
import type { Employee, Product } from '@/types/models';

/** Statuses allowed in a batch status change (SRS §21.4). */
const BATCH_STATUSES: DeviceRepairStatus[] = ['Received', 'Repairing', 'Completed', 'Delivered'];

export interface BatchValues {
  productId?: string;
  estimatedCompletionDate?: string;
  repairEmployeeId?: string;
  repairStatus?: DeviceRepairStatus;
  repairMethod?: RepairMethod;
  failureCause?: string;
  repairAction?: string;
  repairResult?: string;
  testResult?: string;
  note?: string;
}

interface BatchToolbarProps {
  selectedCount: number;
  products: Product[];
  employees: Employee[];
  applying: boolean;
  onApply(applyFields: DeviceBatchField[], values: BatchValues): void;
}

interface FieldRowProps {
  field: DeviceBatchField;
  label: string;
  checked: boolean;
  onCheckedChange(next: boolean): void;
  children: ReactNode;
}

function FieldRow({ field, label, checked, onCheckedChange, children }: FieldRowProps) {
  return (
    <div className="flex items-center gap-2">
      <label className="flex w-36 shrink-0 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-4 w-4 accent-primary"
          checked={checked}
          onChange={(e) => onCheckedChange(e.target.checked)}
          aria-label={`套用${label}`}
        />
        <span title={`勾選以套用「${label}」`}>{label}</span>
      </label>
      <div className={checked ? 'flex-1' : 'flex-1 opacity-50'} data-field={field}>
        {children}
      </div>
    </div>
  );
}

/**
 * Batch update toolbar rendered ABOVE the device table (SRS §21.4).
 * Each field has its own 套用 checkbox; only checked fields are sent
 * via `applyFields`.
 */
export function BatchToolbar({ selectedCount, products, employees, applying, onApply }: BatchToolbarProps) {
  const [checked, setChecked] = useState<Partial<Record<DeviceBatchField, boolean>>>({});
  const [values, setValues] = useState<BatchValues>({});

  const setCheckedFor = (field: DeviceBatchField) => (next: boolean) =>
    setChecked((prev) => ({ ...prev, [field]: next }));
  const setValue = <K extends keyof BatchValues>(key: K, value: BatchValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const applyFields = (Object.keys(checked) as DeviceBatchField[]).filter((f) => checked[f]);

  function handleApply() {
    if (selectedCount === 0) {
      feedback.info('請先勾選要套用的設備列');
      return;
    }
    if (applyFields.length === 0) {
      feedback.info('請勾選至少一個要套用的欄位');
      return;
    }
    onApply(applyFields, values);
  }

  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">
            批次套用（已選 <span className="font-semibold text-primary">{selectedCount}</span> 台）
          </p>
          <Button size="sm" onClick={handleApply} disabled={applying || selectedCount === 0 || applyFields.length === 0}>
            {applying ? '套用中…' : '批次套用'}
          </Button>
        </div>
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 lg:grid-cols-2">
          <FieldRow field="productId" label="產品" checked={!!checked.productId} onCheckedChange={setCheckedFor('productId')}>
            <Select value={values.productId ?? ''} onChange={(e) => setValue('productId', e.target.value)} disabled={!checked.productId}>
              <option value="">請選擇產品…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </Select>
          </FieldRow>
          <FieldRow
            field="estimatedCompletionDate"
            label="預計完修日"
            checked={!!checked.estimatedCompletionDate}
            onCheckedChange={setCheckedFor('estimatedCompletionDate')}
          >
            <Input
              type="date"
              value={values.estimatedCompletionDate ?? ''}
              onChange={(e) => setValue('estimatedCompletionDate', e.target.value)}
              disabled={!checked.estimatedCompletionDate}
            />
          </FieldRow>
          <FieldRow
            field="repairEmployeeId"
            label="維修人員"
            checked={!!checked.repairEmployeeId}
            onCheckedChange={setCheckedFor('repairEmployeeId')}
          >
            <Select
              value={values.repairEmployeeId ?? ''}
              onChange={(e) => setValue('repairEmployeeId', e.target.value)}
              disabled={!checked.repairEmployeeId}
            >
              <option value="">請選擇人員…</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name}
                </option>
              ))}
            </Select>
          </FieldRow>
          <FieldRow
            field="repairStatus"
            label="維修狀態"
            checked={!!checked.repairStatus}
            onCheckedChange={setCheckedFor('repairStatus')}
          >
            <Select
              value={values.repairStatus ?? ''}
              onChange={(e) => setValue('repairStatus', (e.target.value || undefined) as DeviceRepairStatus | undefined)}
              disabled={!checked.repairStatus}
            >
              <option value="">請選擇狀態…</option>
              {BATCH_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {DEVICE_REPAIR_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </FieldRow>
          <FieldRow
            field="repairMethod"
            label="維修方式"
            checked={!!checked.repairMethod}
            onCheckedChange={setCheckedFor('repairMethod')}
          >
            <Select
              value={values.repairMethod ?? ''}
              onChange={(e) => setValue('repairMethod', (e.target.value || undefined) as RepairMethod | undefined)}
              disabled={!checked.repairMethod}
            >
              <option value="">請選擇方式…</option>
              {(Object.keys(REPAIR_METHOD_LABELS) as RepairMethod[]).map((m) => (
                <option key={m} value={m}>
                  {REPAIR_METHOD_LABELS[m]}
                </option>
              ))}
            </Select>
          </FieldRow>
          <FieldRow field="failureCause" label="故障原因" checked={!!checked.failureCause} onCheckedChange={setCheckedFor('failureCause')}>
            <Input value={values.failureCause ?? ''} onChange={(e) => setValue('failureCause', e.target.value)} disabled={!checked.failureCause} />
          </FieldRow>
          <FieldRow field="repairAction" label="維修處置" checked={!!checked.repairAction} onCheckedChange={setCheckedFor('repairAction')}>
            <Input value={values.repairAction ?? ''} onChange={(e) => setValue('repairAction', e.target.value)} disabled={!checked.repairAction} />
          </FieldRow>
          <FieldRow field="repairResult" label="維修結果" checked={!!checked.repairResult} onCheckedChange={setCheckedFor('repairResult')}>
            <Input value={values.repairResult ?? ''} onChange={(e) => setValue('repairResult', e.target.value)} disabled={!checked.repairResult} />
          </FieldRow>
          <FieldRow field="testResult" label="測試結果" checked={!!checked.testResult} onCheckedChange={setCheckedFor('testResult')}>
            <Input value={values.testResult ?? ''} onChange={(e) => setValue('testResult', e.target.value)} disabled={!checked.testResult} />
          </FieldRow>
          <FieldRow field="note" label="備註" checked={!!checked.note} onCheckedChange={setCheckedFor('note')}>
            <Input value={values.note ?? ''} onChange={(e) => setValue('note', e.target.value)} disabled={!checked.note} />
          </FieldRow>
        </div>
      </CardContent>
    </Card>
  );
}
