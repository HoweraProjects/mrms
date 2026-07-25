'use client';

import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  MoreHorizontal,
  ScanBarcode,
  Send,
  Truck,
  XCircle,
} from 'lucide-react';

import { PageHeader } from '@/components/common/PageHeader';
import { AttachmentPanel } from '@/components/feature/AttachmentPanel';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { FormDialog } from '@/components/common/FormDialog';
import { EnumBadge, OverdueTag } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { useAuth } from '@/lib/auth/AuthContext';
import { repairCasesApi } from '@/lib/api/repair-cases';
import { repairDevicesApi, type DeviceBatchField } from '@/lib/api/repair-devices';
import { employeesApi, productsApi } from '@/lib/api/resources';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback, feedbackApiError } from '@/lib/feedback';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import {
  CASE_STATUS_LABELS,
  CASE_STATUS_TONES,
  DEVICE_REPAIR_STATUS_LABELS,
  DEVICE_REPAIR_STATUS_TONES,
  REPAIR_METHOD_LABELS,
  labelOf,
} from '@/lib/enums';
import type { RepairCase, RepairCaseDevice, RepairCaseSummary } from '@/types/models';

import { BatchToolbar, type BatchValues } from './batch-toolbar';
import {
  CancelDeviceDialog,
  CompleteDeviceDialog,
  EditDeviceDialog,
  LoanSpareDialog,
  OutsourceDeviceDialog,
  ReplaceDeviceDialog,
} from './device-dialogs';
import { DeviceDrawer } from './device-drawer';

type DeviceActionType =
  | 'edit'
  | 'complete'
  | 'outsource'
  | 'replace'
  | 'loan'
  | 'cancel'
  | 'detail';

const RESOURCE = 'repair-cases';

// ---------------------------------------------------------------------------
// Summary chips
// ---------------------------------------------------------------------------

function CaseSummaryChips({ summary }: { summary?: RepairCaseSummary }) {
  if (!summary) return null;
  const chips: { label: string; value: number; variant: 'secondary' | 'success' | 'destructive' | 'warning' | 'info' | 'muted' | 'outline' }[] = [
    { label: '共', value: summary.total, variant: 'secondary' },
    { label: '完成', value: summary.completed, variant: 'success' },
    { label: '維修中', value: summary.repairing, variant: 'warning' },
    { label: '逾期', value: summary.overdue, variant: 'destructive' },
    { label: '委外', value: summary.outsourced, variant: 'info' },
    { label: '待客戶確認', value: summary.waitingCustomer, variant: 'outline' },
    { label: '直接替換', value: summary.directReplacement, variant: 'muted' },
    { label: '借出備品', value: summary.spareLoaned, variant: 'muted' },
    { label: '待回件', value: summary.awaitingReturn, variant: 'muted' },
    { label: '已交件', value: summary.delivered, variant: 'muted' },
    { label: '已取消', value: summary.cancelled, variant: 'muted' },
  ];
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips
        .filter((c) => c.label === '共' || c.value > 0)
        .map((c) => (
          <Badge key={c.label} variant={c.variant}>
            {c.label}
            {c.value}
            {c.label === '共' ? '台' : ''}
          </Badge>
        ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Deliver / cancel-case forms
// ---------------------------------------------------------------------------

const deliverSchema = z.object({
  recipient: z.string().max(100).optional().or(z.literal('')),
  method: z.string().max(100).optional().or(z.literal('')),
  note: z.string().max(500).optional().or(z.literal('')),
});
type DeliverValues = z.infer<typeof deliverSchema>;

const cancelCaseSchema = z.object({
  reason: z.string().min(1, '請輸入取消原因').max(500),
});
type CancelCaseValues = z.infer<typeof cancelCaseSchema>;

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function RepairCaseDetailPage() {
  const params = useParams<{ id: string }>();
  const caseId = params.id;
  const router = useRouter();
  const qc = useQueryClient();
  const { has } = useAuth();

  const { data: repairCase, isLoading } = useQuery({
    queryKey: queryKeys.detail(RESOURCE, caseId),
    queryFn: () => repairCasesApi.get(caseId),
    enabled: Boolean(caseId),
  });

  const { data: products } = useQuery({
    queryKey: queryKeys.list('products', { page: 1, pageSize: 200 }),
    queryFn: () => productsApi.list({ page: 1, pageSize: 200 }),
  });
  const { data: employees } = useQuery({
    queryKey: queryKeys.list('employees', { page: 1, pageSize: 200 }),
    queryFn: () => employeesApi.list({ page: 1, pageSize: 200 }),
  });

  const devices = useMemo(() => repairCase?.devices ?? [], [repairCase]);

  function invalidate() {
    qc.invalidateQueries({ queryKey: [RESOURCE] });
    qc.invalidateQueries({ queryKey: ['repair-case-devices'] });
  }

  // ---- selection ----
  const [selected, setSelected] = useState<string[]>([]);
  const allSelected = devices.length > 0 && selected.length === devices.length;
  function toggleAll() {
    setSelected(allSelected ? [] : devices.map((d) => d.id));
  }
  function toggleOne(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  // ---- barcode scan (§21.5) ----
  const scanRef = useRef<HTMLInputElement>(null);
  const [scanValue, setScanValue] = useState('');
  const scanMutation = useMutation({
    mutationFn: (serialNumber: string) =>
      repairDevicesApi.scan({ repairCaseId: caseId, serialNumber }),
    onSuccess: (result) => {
      feedback.success(`已加入序號 ${result.serialNumber}（第 ${result.lineNo} 列）`);
      if (result.masterFound) {
        const bits = [
          result.productName ? `產品：${result.productName}` : null,
          result.customerName ? `客戶：${result.customerName}` : null,
          result.underWarranty != null
            ? `保固：${result.underWarranty ? '保固內' : '已過保'}${result.warrantyEnd ? `（至 ${formatDate(result.warrantyEnd)}）` : ''}`
            : null,
          result.contractNo ? `合約：${result.contractNo}` : null,
        ].filter(Boolean);
        if (bits.length) feedback.info(`主檔符合，已自動帶入：\n${bits.join('\n')}`);
      }
      for (const warning of result.warnings ?? []) feedback.info(warning);
      setScanValue('');
      invalidate();
      scanRef.current?.focus();
    },
    onError: (err) => {
      feedbackApiError(err);
      scanRef.current?.select();
      scanRef.current?.focus();
    },
  });

  function onScanKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const serial = scanValue.trim();
    if (!serial || scanMutation.isPending) return;
    scanMutation.mutate(serial);
  }

  // ---- 新增設備列 ----
  const [generateCount, setGenerateCount] = useState('1');
  const generateMutation = useMutation({
    mutationFn: (count: number) => repairCasesApi.generateDevices(caseId, count),
    onSuccess: (_, count) => {
      feedback.success(`已新增 ${count} 列設備`);
      invalidate();
    },
    onError: feedbackApiError,
  });

  // ---- batch update (§21.4) ----
  const [batchFailures, setBatchFailures] = useState<
    { lineNo: number | string; serial?: string | null; error: string }[]
  >([]);
  const batchMutation = useMutation({
    mutationFn: (body: { applyFields: DeviceBatchField[]; values: BatchValues }) =>
      repairDevicesApi.batchUpdate({
        deviceIds: selected,
        applyFields: body.applyFields,
        ...body.values,
      }),
    onSuccess: (res) => {
      const results = res.results ?? [];
      const failed = results.filter((r) => !r.success);
      const okCount = results.length - failed.length;
      if (failed.length === 0) {
        feedback.success(`批次套用完成（${okCount} 台）`);
        setBatchFailures([]);
        setSelected([]);
      } else {
        feedback.error(`批次套用：成功 ${okCount} 台，失敗 ${failed.length} 台`);
        setBatchFailures(
          failed.map((f) => {
            const device = devices.find((d) => d.id === f.deviceId);
            return {
              lineNo: device?.lineNo ?? '?',
              serial: device?.serialNumber,
              error: f.error || '更新失敗',
            };
          }),
        );
      }
      invalidate();
    },
    onError: feedbackApiError,
  });

  // ---- case-level actions ----
  const [confirmAction, setConfirmAction] = useState<'submit' | 'receive' | null>(null);
  const [deliverOpen, setDeliverOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const submitMutation = useMutation({
    mutationFn: () => repairCasesApi.submit(caseId),
    onSuccess: () => {
      feedback.success('送修單已送出');
      invalidate();
    },
    onError: feedbackApiError,
  });
  const receiveMutation = useMutation({
    mutationFn: () => repairCasesApi.technicalReceive(caseId),
    onSuccess: () => {
      feedback.success('已完成技術點收');
      invalidate();
    },
    onError: feedbackApiError,
  });

  const deliverForm = useForm<DeliverValues>({
    resolver: zodResolver(deliverSchema),
    defaultValues: { recipient: '', method: '', note: '' },
  });
  const deliverMutation = useMutation({
    mutationFn: (values: DeliverValues) =>
      repairCasesApi.deliver(caseId, {
        deviceIds: selected.length > 0 ? selected : undefined,
        recipient: values.recipient || undefined,
        method: values.method || undefined,
        note: values.note || undefined,
      }),
    onSuccess: () => {
      feedback.success('已完成交付');
      setDeliverOpen(false);
      setSelected([]);
      invalidate();
    },
  });

  const cancelForm = useForm<CancelCaseValues>({
    resolver: zodResolver(cancelCaseSchema),
    defaultValues: { reason: '' },
  });
  const cancelMutation = useMutation({
    mutationFn: (values: CancelCaseValues) => repairCasesApi.cancel(caseId, values),
    onSuccess: () => {
      feedback.success('送修單已取消');
      setCancelOpen(false);
      invalidate();
    },
  });

  // ---- device row actions ----
  const [deviceAction, setDeviceAction] = useState<{ type: DeviceActionType; device: RepairCaseDevice } | null>(null);
  const startMutation = useMutation({
    mutationFn: (id: string) => repairDevicesApi.startRepair(id),
    onSuccess: () => {
      feedback.success('已開始維修');
      invalidate();
    },
    onError: feedbackApiError,
  });

  function deviceMenu(device: RepairCaseDevice) {
    const s = device.repairStatus;
    const active = !['Completed', 'Delivered', 'Cancelled'].includes(s);
    const canEditDevice = has(PERM.DeviceRepairEdit);
    const items: { key: DeviceActionType | 'start'; label: string; show: boolean; danger?: boolean }[] = [
      { key: 'edit', label: '編輯', show: active && canEditDevice },
      { key: 'start', label: '開始維修', show: s === 'Received' && canEditDevice },
      { key: 'complete', label: '完修', show: s === 'Repairing' && canEditDevice },
      { key: 'outsource', label: '委外', show: ['Received', 'Repairing'].includes(s) && has(PERM.OutsourcingCreate) },
      { key: 'replace', label: '直接替換', show: active && s !== 'PendingReceipt' && has(PERM.SpareCreate), danger: true },
      { key: 'loan', label: '借出備品', show: active && s !== 'PendingReceipt' && !device.spareProvided && has(PERM.SpareCreate) },
      { key: 'cancel', label: '取消', show: active && canEditDevice, danger: true },
      { key: 'detail', label: '詳細', show: true },
    ];
    const visible = items.filter((i) => i.show);
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="設備操作" onClick={(e) => e.stopPropagation()}>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {visible.map((item, idx) => (
            <div key={item.key}>
              {item.danger && idx > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                className={item.danger ? 'text-destructive focus:text-destructive' : undefined}
                onSelect={() => {
                  if (item.key === 'start') startMutation.mutate(device.id);
                  else setDeviceAction({ type: item.key, device });
                }}
              >
                {item.label}
              </DropdownMenuItem>
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  // ---- render ----
  if (isLoading || !repairCase) {
    return (
      <RequirePermission code={PERM.RepairCaseView}>
        <p className="py-16 text-center text-sm text-muted-foreground">
          {isLoading ? '載入中…' : '找不到此送修單'}
        </p>
      </RequirePermission>
    );
  }

  const c: RepairCase = repairCase;
  const completedCount = c.summary?.completed ?? 0;
  const cancellable = !['Delivered', 'Cancelled'].includes(c.caseStatus);

  return (
    <RequirePermission code={PERM.RepairCaseView}>
      <PageHeader
        title={`送修單 ${c.repairReceiptNo}`}
        description="案件表頭＋設備明細（SRS §21）"
        actions={
          <>
            <Button variant="ghost" onClick={() => router.push('/repair-cases')}>
              <ArrowLeft className="h-4 w-4" />
              返回列表
            </Button>
            {c.caseStatus === 'Draft' ? (
              <PermissionGate code={PERM.RepairCaseSubmit}>
                <Button onClick={() => setConfirmAction('submit')} disabled={submitMutation.isPending}>
                  <Send className="h-4 w-4" />
                  送出
                </Button>
              </PermissionGate>
            ) : null}
            {c.caseStatus === 'Submitted' ? (
              <PermissionGate code={PERM.RepairCaseEdit}>
                <Button onClick={() => setConfirmAction('receive')} disabled={receiveMutation.isPending}>
                  <CheckCircle2 className="h-4 w-4" />
                  技術點收
                </Button>
              </PermissionGate>
            ) : null}
            {completedCount > 0 ? (
              <PermissionGate code={PERM.RepairCaseEdit}>
                <Button
                  variant="outline"
                  onClick={() => {
                    deliverForm.reset({ recipient: '', method: '', note: '' });
                    setDeliverOpen(true);
                  }}
                >
                  <Truck className="h-4 w-4" />
                  交付
                </Button>
              </PermissionGate>
            ) : null}
            {cancellable ? (
              <PermissionGate code={PERM.RepairCaseEdit}>
                <Button
                  variant="destructive"
                  onClick={() => {
                    cancelForm.reset({ reason: '' });
                    setCancelOpen(true);
                  }}
                >
                  <XCircle className="h-4 w-4" />
                  取消
                </Button>
              </PermissionGate>
            ) : null}
          </>
        }
      />

      {/* ---- Case header card ---- */}
      <Card className="mt-4">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-base">案件資訊</CardTitle>
          <div className="flex items-center gap-2">
            {c.isUrgent ? <Badge variant="destructive">急件</Badge> : null}
            <EnumBadge value={c.caseStatus} labels={CASE_STATUS_LABELS} tones={CASE_STATUS_TONES} />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">客戶</dt>
              <dd className="text-sm font-medium">{c.customerName || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">專案編號</dt>
              <dd className="text-sm">{c.projectNo || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">收件日期</dt>
              <dd className="text-sm">{formatDate(c.receivedDate)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">收件人</dt>
              <dd className="text-sm">{c.acceptedByName || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">技術點收</dt>
              <dd className="text-sm">
                {c.technicalReceivedBy
                  ? `${c.technicalReceivedBy}（${formatDateTime(c.technicalReceivedAt)}）`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">合約</dt>
              <dd className="text-sm">{c.contractNo || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">金額（未稅／稅額／含稅）</dt>
              <dd className="text-sm">
                {formatMoney(c.totalNetAmount)} ／ {formatMoney(c.totalTaxAmount)} ／{' '}
                <span className="font-semibold">{formatMoney(c.totalGrossAmount)}</span>
                {c.currency ? ` ${c.currency}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">備註</dt>
              <dd className="text-sm">{c.remarks || '—'}</dd>
            </div>
            {c.cancelReason ? (
              <div className="col-span-2 md:col-span-4">
                <dt className="text-xs text-destructive">取消原因</dt>
                <dd className="text-sm text-destructive">{c.cancelReason}</dd>
              </div>
            ) : null}
          </dl>
          <CaseSummaryChips summary={c.summary} />
        </CardContent>
      </Card>

      {/* ---- Barcode scan (§21.5) + generate rows ---- */}
      <PermissionGate code={PERM.DeviceRepairEdit}>
        <Card className="mt-4 border-primary/40">
          <CardContent className="flex flex-wrap items-center gap-3 py-4">
            <div className="flex min-w-[280px] flex-1 items-center gap-2">
              <ScanBarcode className="h-6 w-6 shrink-0 text-primary" />
              <Input
                ref={scanRef}
                autoFocus
                value={scanValue}
                onChange={(e) => setScanValue(e.target.value)}
                onKeyDown={onScanKeyDown}
                placeholder="條碼掃描／輸入序號後按 Enter，可連續掃描…"
                aria-label="條碼掃描"
                disabled={scanMutation.isPending}
                className="text-base"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">新增空白列</span>
              <Input
                type="number"
                min={1}
                max={100}
                value={generateCount}
                onChange={(e) => setGenerateCount(e.target.value)}
                className="w-20"
                aria-label="新增設備列數"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const count = Number(generateCount);
                  if (!Number.isInteger(count) || count < 1) {
                    feedback.info('請輸入正確的列數');
                    return;
                  }
                  generateMutation.mutate(count);
                }}
                disabled={generateMutation.isPending}
              >
                新增設備列
              </Button>
            </div>
          </CardContent>
        </Card>
      </PermissionGate>

      {/* ---- Batch toolbar (§21.4, above the table) ---- */}
      <PermissionGate code={PERM.DeviceRepairEdit}>
        <div className="mt-4">
          <BatchToolbar
            selectedCount={selected.length}
            products={products?.items ?? []}
            employees={employees?.items ?? []}
            applying={batchMutation.isPending}
            onApply={(applyFields, values) => batchMutation.mutate({ applyFields, values })}
          />
          {batchFailures.length > 0 ? (
            <div className="mt-2 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">
              <p className="font-medium">部分設備套用失敗：</p>
              <ul className="mt-1 list-inside list-disc">
                {batchFailures.map((f, i) => (
                  <li key={i}>
                    第 {f.lineNo} 列{f.serial ? `（${f.serial}）` : ''}：{f.error}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </PermissionGate>

      {/* ---- Devices table ---- */}
      <div className="mt-4 rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-primary"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="全選"
                />
              </TableHead>
              <TableHead className="w-14">列號</TableHead>
              <TableHead>序號</TableHead>
              <TableHead>產品</TableHead>
              <TableHead>狀態</TableHead>
              <TableHead>維修方式</TableHead>
              <TableHead>維修人員</TableHead>
              <TableHead>預計完修</TableHead>
              <TableHead>實際完修</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {devices.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="h-24 text-center text-muted-foreground">
                  尚無設備列，請使用條碼掃描或「新增設備列」。
                </TableCell>
              </TableRow>
            ) : (
              devices.map((device) => (
                <TableRow key={device.id} data-state={selected.includes(device.id) ? 'selected' : undefined}>
                  <TableCell>
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      checked={selected.includes(device.id)}
                      onChange={() => toggleOne(device.id)}
                      aria-label={`選取第 ${device.lineNo} 列`}
                    />
                  </TableCell>
                  <TableCell>{device.lineNo}</TableCell>
                  <TableCell className="font-medium">{device.serialNumber || <span className="text-muted-foreground">（未填）</span>}</TableCell>
                  <TableCell>{device.productName || '—'}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1">
                      <EnumBadge
                        value={device.repairStatus}
                        labels={DEVICE_REPAIR_STATUS_LABELS}
                        tones={DEVICE_REPAIR_STATUS_TONES}
                      />
                      <OverdueTag show={device.isOverdue} />
                      {device.spareProvided ? <Badge variant="muted">備品</Badge> : null}
                      {device.directReplacement ? <Badge variant="muted">替換</Badge> : null}
                      {device.awaitingVendorReturn ? <Badge variant="muted">待回件</Badge> : null}
                    </div>
                  </TableCell>
                  <TableCell>{labelOf(REPAIR_METHOD_LABELS, device.repairMethod)}</TableCell>
                  <TableCell>{device.repairEmployeeName || '—'}</TableCell>
                  <TableCell>{formatDate(device.estimatedCompletionDate)}</TableCell>
                  <TableCell>{formatDate(device.actualCompletionDate)}</TableCell>
                  <TableCell>{deviceMenu(device)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* ---- Attachments (§16) ---- */}
      <AttachmentPanel entityType="REPAIR_CASE" entityId={caseId} className="mt-4" />

      {/* ---- Case action dialogs ---- */}
      <ConfirmDialog
        open={confirmAction === 'submit'}
        onOpenChange={(open) => (!open ? setConfirmAction(null) : undefined)}
        title="送出送修單"
        description={`確定要送出送修單「${c.repairReceiptNo}」嗎？`}
        confirmLabel="送出"
        onConfirm={async () => {
          // Errors surface via the mutation's onError toast.
          await submitMutation.mutateAsync().catch(() => undefined);
          setConfirmAction(null);
        }}
      />
      <ConfirmDialog
        open={confirmAction === 'receive'}
        onOpenChange={(open) => (!open ? setConfirmAction(null) : undefined)}
        title="技術點收"
        description={`確定要完成送修單「${c.repairReceiptNo}」的技術點收嗎？`}
        confirmLabel="點收"
        onConfirm={async () => {
          await receiveMutation.mutateAsync().catch(() => undefined);
          setConfirmAction(null);
        }}
      />

      <FormDialog
        open={deliverOpen}
        onOpenChange={setDeliverOpen}
        title="交付設備"
        description={
          selected.length > 0
            ? `將交付勾選的 ${selected.length} 台設備。`
            : '未勾選設備時，交付所有已完修設備。'
        }
        formId="case-deliver-form"
        submitLabel="交付"
        submitting={deliverMutation.isPending}
      >
        <Form {...deliverForm}>
          <form
            id="case-deliver-form"
            onSubmit={deliverForm.handleSubmit(async (values) => {
              try {
                await deliverMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(deliverForm, err);
              }
            })}
            className="grid grid-cols-1 gap-4"
          >
            <FormField
              control={deliverForm.control}
              name="recipient"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>收件人</FormLabel>
                  <FormControl>
                    <Input autoFocus {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={deliverForm.control}
              name="method"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>交付方式</FormLabel>
                  <FormControl>
                    <Input placeholder="自取／宅配／貨運…" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={deliverForm.control}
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
            {deliverForm.formState.errors.root ? (
              <p className="text-sm text-destructive">{deliverForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      <FormDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="取消送修單"
        description="取消後整張送修單不再進行，此動作無法復原。"
        formId="case-cancel-form"
        submitLabel="取消送修單"
        submitVariant="destructive"
        submitting={cancelMutation.isPending}
      >
        <Form {...cancelForm}>
          <form
            id="case-cancel-form"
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

      {/* ---- Device action dialogs ---- */}
      {deviceAction?.type === 'edit' ? (
        <EditDeviceDialog
          device={deviceAction.device}
          open
          onOpenChange={(open) => (!open ? setDeviceAction(null) : undefined)}
          onSuccess={invalidate}
          products={products?.items ?? []}
          employees={employees?.items ?? []}
        />
      ) : null}
      {deviceAction?.type === 'complete' ? (
        <CompleteDeviceDialog
          device={deviceAction.device}
          open
          onOpenChange={(open) => (!open ? setDeviceAction(null) : undefined)}
          onSuccess={invalidate}
          employees={employees?.items ?? []}
        />
      ) : null}
      {deviceAction?.type === 'outsource' ? (
        <OutsourceDeviceDialog
          device={deviceAction.device}
          open
          onOpenChange={(open) => (!open ? setDeviceAction(null) : undefined)}
          onSuccess={invalidate}
        />
      ) : null}
      {deviceAction?.type === 'replace' ? (
        <ReplaceDeviceDialog
          device={deviceAction.device}
          open
          onOpenChange={(open) => (!open ? setDeviceAction(null) : undefined)}
          onSuccess={invalidate}
        />
      ) : null}
      {deviceAction?.type === 'loan' ? (
        <LoanSpareDialog
          device={deviceAction.device}
          open
          onOpenChange={(open) => (!open ? setDeviceAction(null) : undefined)}
          onSuccess={invalidate}
        />
      ) : null}
      {deviceAction?.type === 'cancel' ? (
        <CancelDeviceDialog
          device={deviceAction.device}
          open
          onOpenChange={(open) => (!open ? setDeviceAction(null) : undefined)}
          onSuccess={invalidate}
        />
      ) : null}
      <DeviceDrawer
        device={deviceAction?.type === 'detail' ? deviceAction.device : null}
        open={deviceAction?.type === 'detail'}
        onOpenChange={(open) => (!open ? setDeviceAction(null) : undefined)}
      />
    </RequirePermission>
  );
}
