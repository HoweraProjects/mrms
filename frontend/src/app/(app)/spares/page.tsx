'use client';

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { History, MoreHorizontal, Pencil, Plus, SlidersHorizontal } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';

import { PageHeader } from '@/components/common/PageHeader';
import { DataTable } from '@/components/common/DataTable';
import { FormDialog } from '@/components/common/FormDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
import { EnumBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { useListState } from '@/hooks/useListState';
import { spareDevicesApi, type SpareDeviceBody } from '@/lib/api/spares';
import { productsApi } from '@/lib/api/resources';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback, feedbackApiError } from '@/lib/feedback';
import { formatDateTime } from '@/lib/format';
import { useAuth } from '@/lib/auth/AuthContext';
import { PERM } from '@/lib/permissions';
import {
  SPARE_DEVICE_STATUS_LABELS,
  SPARE_DEVICE_STATUS_TONES,
  type SpareDeviceStatus,
} from '@/lib/enums';
import {
  SPARE_MOVEMENT_TYPE_LABELS,
  SPARE_SOURCE_TYPE_LABELS,
  type SpareDeviceRow,
  type SpareMovementRow,
} from '@/components/feature/backend-types';

const RESOURCE = 'spare-devices';

const upsertSchema = z.object({
  serialNumber: z.string().min(1, '請輸入序號').max(100),
  productId: z.string().optional().or(z.literal('')),
  location: z.string().max(100).optional().or(z.literal('')),
  sourceType: z.enum(['PURCHASED', 'REPAIRED_RETURN']),
  note: z.string().max(500).optional().or(z.literal('')),
});
type UpsertValues = z.infer<typeof upsertSchema>;

const UPSERT_EMPTY: UpsertValues = {
  serialNumber: '',
  productId: '',
  location: '',
  sourceType: 'PURCHASED',
  note: '',
};

/** Statuses allowed for manual adjustment (借出/移轉 happen via workflows). */
const ADJUSTABLE_STATUSES = ['Available', 'Repairing', 'Outsourced', 'Scrapped'] as const;
type AdjustableStatus = (typeof ADJUSTABLE_STATUSES)[number];

const adjustSchema = z.object({
  status: z.enum(['Available', 'Repairing', 'Outsourced', 'Scrapped']),
  reason: z.string().min(1, '請輸入調整原因').max(500),
});
type AdjustValues = z.infer<typeof adjustSchema>;

const UPSERT_FORM_ID = 'spare-upsert-form';
const ADJUST_FORM_ID = 'spare-adjust-form';

export default function SparesPage() {
  const qc = useQueryClient();
  const { has } = useAuth();
  const { page, setPage, search, setSearch, params } = useListState();
  const [status, setStatus] = useState('');

  const [editing, setEditing] = useState<SpareDeviceRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [adjusting, setAdjusting] = useState<SpareDeviceRow | null>(null);
  const [scrapConfirm, setScrapConfirm] = useState<AdjustValues | null>(null);
  const [movementsFor, setMovementsFor] = useState<SpareDeviceRow | null>(null);

  const listParams = useMemo(
    () => ({ ...params, status: status || undefined }),
    [params, status],
  );

  const { data, isFetching } = useQuery({
    queryKey: queryKeys.list(RESOURCE, listParams),
    queryFn: () => spareDevicesApi.list(listParams),
    placeholderData: keepPreviousData,
  });

  const { data: products } = useQuery({
    queryKey: queryKeys.list('products', { page: 1, pageSize: 200 }),
    queryFn: () => productsApi.list({ page: 1, pageSize: 200 }),
    enabled: dialogOpen,
  });

  const { data: movements, isLoading: movementsLoading } = useQuery({
    queryKey: ['spare-devices', 'movements', movementsFor?.id ?? ''],
    queryFn: async () =>
      (await spareDevicesApi.movements(movementsFor!.id)) as unknown as SpareMovementRow[],
    enabled: Boolean(movementsFor),
  });

  const form = useForm<UpsertValues>({ resolver: zodResolver(upsertSchema), defaultValues: UPSERT_EMPTY });
  const adjustForm = useForm<AdjustValues>({
    resolver: zodResolver(adjustSchema),
    defaultValues: { status: 'Available', reason: '' },
  });

  function invalidate() {
    qc.invalidateQueries({ queryKey: [RESOURCE] });
  }

  const upsertMutation = useMutation({
    mutationFn: (values: UpsertValues) => {
      const body = {
        serialNumber: values.serialNumber,
        productId: values.productId || undefined,
        location: values.location || undefined,
        sourceType: values.sourceType,
        note: values.note || undefined,
        version: editing?.version,
      } as SpareDeviceBody;
      return editing
        ? spareDevicesApi.update(editing.id, body)
        : spareDevicesApi.create(body);
    },
    onSuccess: () => {
      invalidate();
      feedback.success(editing ? '備品已更新' : '備品已新增');
      setDialogOpen(false);
    },
  });

  const adjustMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: AdjustValues }) =>
      spareDevicesApi.adjust(id, { status: values.status, reason: values.reason }),
    onSuccess: () => {
      invalidate();
      feedback.success('狀態已調整');
      setAdjusting(null);
      setScrapConfirm(null);
    },
    onError: feedbackApiError,
  });

  function openCreate() {
    setEditing(null);
    form.reset(UPSERT_EMPTY);
    setDialogOpen(true);
  }

  function openEdit(row: SpareDeviceRow) {
    setEditing(row);
    form.reset({
      serialNumber: row.serialNumber,
      productId: row.productId ?? '',
      location: row.location ?? '',
      sourceType: row.sourceType === 'REPAIRED_RETURN' ? 'REPAIRED_RETURN' : 'PURCHASED',
      note: row.note ?? '',
    });
    setDialogOpen(true);
  }

  function openAdjust(row: SpareDeviceRow) {
    setAdjusting(row);
    adjustForm.reset({
      status: (ADJUSTABLE_STATUSES as readonly string[]).includes(row.status)
        ? (row.status as AdjustableStatus)
        : 'Available',
      reason: '',
    });
  }

  async function onSubmitUpsert(values: UpsertValues) {
    try {
      await upsertMutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  function onSubmitAdjust(values: AdjustValues) {
    if (!adjusting) return;
    if (values.status === 'Scrapped') {
      // 報廢 is irreversible — require an explicit danger confirmation.
      setScrapConfirm(values);
      return;
    }
    adjustMutation.mutate({ id: adjusting.id, values });
  }

  const canEdit = has(PERM.SpareEdit);

  const columns = useMemo<ColumnDef<SpareDeviceRow>[]>(
    () => [
      {
        accessorKey: 'serialNumber',
        header: '序號',
        cell: ({ row }) => <span className="font-medium">{row.original.serialNumber}</span>,
      },
      {
        accessorKey: 'productName',
        header: '產品',
        cell: ({ row }) => row.original.productName || '—',
      },
      {
        accessorKey: 'status',
        header: '狀態',
        cell: ({ row }) => (
          <EnumBadge
            value={row.original.status}
            labels={SPARE_DEVICE_STATUS_LABELS}
            tones={SPARE_DEVICE_STATUS_TONES}
          />
        ),
      },
      {
        accessorKey: 'sourceType',
        header: '來源',
        cell: ({ row }) => (
          <Badge variant="outline">
            {SPARE_SOURCE_TYPE_LABELS[row.original.sourceType] ?? row.original.sourceType}
          </Badge>
        ),
      },
      {
        accessorKey: 'location',
        header: '存放位置',
        cell: ({ row }) => row.original.location || '—',
      },
      {
        accessorKey: 'currentCustomerName',
        header: '目前客戶',
        cell: ({ row }) => row.original.currentCustomerName || '—',
      },
      {
        id: 'actions',
        header: '',
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="操作">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canEdit ? (
                <>
                  <DropdownMenuItem onSelect={() => openEdit(row.original)}>
                    <Pencil className="h-4 w-4" />
                    編輯
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openAdjust(row.original)}>
                    <SlidersHorizontal className="h-4 w-4" />
                    調整狀態
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem onSelect={() => setMovementsFor(row.original)}>
                <History className="h-4 w-4" />
                異動紀錄
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canEdit],
  );

  return (
    <RequirePermission code={PERM.SpareView}>
      <PageHeader
        title="備品庫"
        description="備品庫存管理（狀態、來源與異動紀錄）"
        actions={
          <PermissionGate code={PERM.SpareCreate}>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              新增備品
            </Button>
          </PermissionGate>
        }
      />

      <DataTable
        columns={columns}
        data={(data?.items ?? []) as unknown as SpareDeviceRow[]}
        meta={data?.meta}
        loading={isFetching}
        page={page}
        onPageChange={setPage}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="搜尋備品序號…"
        toolbar={
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="w-40"
            aria-label="狀態篩選"
          >
            <option value="">全部狀態</option>
            {(Object.keys(SPARE_DEVICE_STATUS_LABELS) as SpareDeviceStatus[]).map((value) => (
              <option key={value} value={value}>
                {SPARE_DEVICE_STATUS_LABELS[value]}
              </option>
            ))}
          </Select>
        }
      />

      {/* ---- Create / edit dialog ---- */}
      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? '編輯備品' : '新增備品'}
        formId={UPSERT_FORM_ID}
        submitting={upsertMutation.isPending}
      >
        <Form {...form}>
          <form
            id={UPSERT_FORM_ID}
            onSubmit={form.handleSubmit(onSubmitUpsert)}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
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
                      <option value="">請選擇產品…</option>
                      {(products?.items ?? []).map((p) => (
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
              name="location"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>存放位置</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="sourceType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>來源</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      <option value="PURCHASED">採購</option>
                      <option value="REPAIRED_RETURN">維修回收</option>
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
            {form.formState.errors.root ? (
              <p className="text-sm text-destructive sm:col-span-2">
                {form.formState.errors.root.message}
              </p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      {/* ---- Adjust status dialog ---- */}
      <FormDialog
        open={Boolean(adjusting)}
        onOpenChange={(open) => (!open ? setAdjusting(null) : undefined)}
        title={`調整狀態 — ${adjusting?.serialNumber ?? ''}`}
        description="手動調整備品狀態（借出／歸還請由維修設備流程操作）"
        formId={ADJUST_FORM_ID}
        submitLabel="調整"
        submitting={adjustMutation.isPending}
      >
        <Form {...adjustForm}>
          <form
            id={ADJUST_FORM_ID}
            onSubmit={adjustForm.handleSubmit(onSubmitAdjust)}
            className="grid grid-cols-1 gap-4"
          >
            <FormField
              control={adjustForm.control}
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>調整後狀態</FormLabel>
                  <FormControl>
                    <Select autoFocus {...field}>
                      {ADJUSTABLE_STATUSES.map((value) => (
                        <option key={value} value={value}>
                          {SPARE_DEVICE_STATUS_LABELS[value]}
                        </option>
                      ))}
                    </Select>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={adjustForm.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>調整原因</FormLabel>
                  <FormControl>
                    <Textarea rows={3} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {adjustForm.formState.errors.root ? (
              <p className="text-sm text-destructive">
                {adjustForm.formState.errors.root.message}
              </p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      {/* ---- Scrap danger confirm ---- */}
      <ConfirmDialog
        open={Boolean(scrapConfirm)}
        onOpenChange={(open) => (!open ? setScrapConfirm(null) : undefined)}
        title="報廢備品"
        description={`確定要將備品「${adjusting?.serialNumber ?? ''}」報廢嗎？此動作無法復原。`}
        confirmLabel="報廢"
        variant="destructive"
        onConfirm={async () => {
          if (adjusting && scrapConfirm) {
            await adjustMutation
              .mutateAsync({ id: adjusting.id, values: scrapConfirm })
              .catch(() => undefined);
          }
        }}
      />

      {/* ---- Movements drawer ---- */}
      <Sheet
        open={Boolean(movementsFor)}
        onOpenChange={(open) => (!open ? setMovementsFor(null) : undefined)}
      >
        <SheetContent>
          <SheetHeader>
            <SheetTitle>異動紀錄 — {movementsFor?.serialNumber}</SheetTitle>
            <SheetDescription>
              備品庫存異動歷程（僅供查閱，紀錄不可修改）
            </SheetDescription>
          </SheetHeader>
          {movementsLoading ? (
            <p className="py-8 text-center text-sm text-muted-foreground">載入中…</p>
          ) : (movements ?? []).length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">尚無異動紀錄</p>
          ) : (
            <ol className="space-y-3">
              {(movements ?? []).map((m) => (
                <li key={m.id} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">
                      {SPARE_MOVEMENT_TYPE_LABELS[m.movementType] ?? m.movementType}
                    </Badge>
                    <span className="text-sm text-muted-foreground">狀態變更為</span>
                    <EnumBadge
                      value={m.statusAfter}
                      labels={SPARE_DEVICE_STATUS_LABELS}
                      tones={SPARE_DEVICE_STATUS_TONES}
                    />
                    <span className="ml-auto text-xs text-muted-foreground">
                      {formatDateTime(m.occurredAt)}
                    </span>
                  </div>
                  {m.reason ? (
                    <p className="mt-2 text-sm text-muted-foreground">{m.reason}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </SheetContent>
      </Sheet>
    </RequirePermission>
  );
}
