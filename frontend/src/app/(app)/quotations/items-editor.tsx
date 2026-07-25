'use client';

import { useFieldArray, type UseFormReturn } from 'react-hook-form';
import { Plus, Trash2 } from 'lucide-react';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import {
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from '@/components/ui/form';
import { formatMoney } from '@/lib/format';
import type { RepairCaseDevice } from '@/types/models';

/** One editable quotation item row. */
export const quotationItemSchema = z.object({
  repairCaseDeviceId: z.string().optional().or(z.literal('')),
  description: z.string().min(1, '請輸入項目說明').max(200),
  quantity: z.coerce.number().min(1, '數量至少為 1'),
  unitPrice: z.coerce.number().min(0, '單價不可為負'),
});

export const quotationItemsSchema = z
  .array(quotationItemSchema)
  .min(1, '至少需要一個報價項目');

export type QuotationItemFormValue = z.infer<typeof quotationItemSchema>;
export interface QuotationItemsFormShape {
  items: QuotationItemFormValue[];
}

export const EMPTY_ITEM: QuotationItemFormValue = {
  repairCaseDeviceId: '',
  description: '',
  quantity: 1,
  unitPrice: 0,
};

/** Client-side 5% tax preview (hint only — server is authoritative). */
export function previewAmounts(items: QuotationItemFormValue[] | undefined) {
  const net = (items ?? []).reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0),
    0,
  );
  const tax = Math.round(net * 0.05);
  return { net, tax, gross: net + tax };
}

interface ItemsEditorProps {
  form: UseFormReturn<QuotationItemsFormShape>;
  /** Case devices offered in the per-item device picker. */
  devices: RepairCaseDevice[];
}

/**
 * Dynamic quotation item rows (description / device / qty / unit price)
 * with a client-side 5% tax preview.
 */
export function QuotationItemsEditor({ form, devices }: ItemsEditorProps) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });
  const watched = form.watch('items');
  const { net, tax, gross } = previewAmounts(watched);

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_9rem_4.5rem_6rem_2rem] items-center gap-2 text-xs text-muted-foreground">
        <span>項目說明</span>
        <span>設備（選填）</span>
        <span>數量</span>
        <span>單價</span>
        <span />
      </div>
      {fields.map((row, index) => (
        <div key={row.id} className="grid grid-cols-[1fr_9rem_4.5rem_6rem_2rem] items-start gap-2">
          <FormField
            control={form.control}
            name={`items.${index}.description`}
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input placeholder="項目說明" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name={`items.${index}.repairCaseDeviceId`}
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Select {...field}>
                    <option value="">不指定</option>
                    {devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        #{d.lineNo} {d.serialNumber || '（無序號）'}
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
            name={`items.${index}.quantity`}
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input type="number" min={1} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name={`items.${index}.unitPrice`}
            render={({ field }) => (
              <FormItem>
                <FormControl>
                  <Input type="number" min={0} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="刪除項目"
            onClick={() => remove(index)}
            disabled={fields.length <= 1}
          >
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <Button type="button" variant="outline" size="sm" onClick={() => append({ ...EMPTY_ITEM })}>
          <Plus className="h-4 w-4" />
          新增項目
        </Button>
        <p className="text-sm text-muted-foreground">
          未稅 {formatMoney(net)} ＋ 稅額 {formatMoney(tax)} ＝{' '}
          <span className="font-semibold text-foreground">含稅 {formatMoney(gross)}</span>
          <span className="ml-1 text-xs">（以 5% 試算，僅供參考）</span>
        </p>
      </div>
    </div>
  );
}
