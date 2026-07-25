'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useForm, type UseFormReturn } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Lock, Pencil, Plus, Send } from 'lucide-react';

import { PageHeader } from '@/components/common/PageHeader';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { FormDialog } from '@/components/common/FormDialog';
import { EnumBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { quotationsApi } from '@/lib/api/quotations';
import { repairCasesApi } from '@/lib/api/repair-cases';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback, feedbackApiError } from '@/lib/feedback';
import { formatDate, formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import {
  QUOTATION_STATUS_LABELS,
  QUOTATION_STATUS_TONES,
  QUOTATION_TYPE_LABELS,
  QUOTATION_TYPE_TONES,
} from '@/lib/enums';
import type { Quotation, QuotationVersion } from '@/types/models';

import {
  EMPTY_ITEM,
  QuotationItemsEditor,
  quotationItemsSchema,
  type QuotationItemsFormShape,
} from '../items-editor';

const RESOURCE = 'quotations';

const editSchema = z.object({
  validUntil: z.string().optional().or(z.literal('')),
  items: quotationItemsSchema,
});
type EditValues = z.infer<typeof editSchema>;

const issueSchema = z.object({ needsCustomerConfirmation: z.boolean() });
type IssueValues = z.infer<typeof issueSchema>;

const acceptSchema = z.object({ acceptedBy: z.string().min(1, '請輸入接受人') });
type AcceptValues = z.infer<typeof acceptSchema>;

const rejectSchema = z.object({
  reason: z.string().min(1, '請輸入拒絕原因').max(500),
  cancelDevices: z.boolean(),
});
type RejectValues = z.infer<typeof rejectSchema>;

const newVersionSchema = z.object({
  quotationType: z.enum(['ADDITIONAL', 'ADJUSTMENT']),
  reason: z.string().min(1, '請輸入原因').max(500),
  editItems: z.boolean(),
  items: quotationItemsSchema,
});
type NewVersionValues = z.infer<typeof newVersionSchema>;

function versionItemsToForm(version?: QuotationVersion) {
  const items = (version?.items ?? []).map((item) => ({
    repairCaseDeviceId: item.repairCaseDeviceId ?? '',
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
  }));
  return items.length > 0 ? items : [{ ...EMPTY_ITEM }];
}

export default function QuotationDetailPage() {
  const params = useParams<{ id: string }>();
  const quotationId = params.id;
  const router = useRouter();
  const qc = useQueryClient();

  const { data: quotation, isLoading } = useQuery({
    queryKey: queryKeys.detail(RESOURCE, quotationId),
    queryFn: () => quotationsApi.get(quotationId),
    enabled: Boolean(quotationId),
  });

  const { data: repairCase } = useQuery({
    queryKey: queryKeys.detail('repair-cases', quotation?.repairCaseId ?? ''),
    queryFn: () => repairCasesApi.get(quotation!.repairCaseId),
    enabled: Boolean(quotation?.repairCaseId),
  });

  function invalidate() {
    qc.invalidateQueries({ queryKey: [RESOURCE] });
  }

  const [dialog, setDialog] = useState<
    'edit' | 'issue' | 'sendConfirm' | 'accept' | 'reject' | 'newVersion' | null
  >(null);

  const editForm = useForm<EditValues>({ resolver: zodResolver(editSchema) });
  const issueForm = useForm<IssueValues>({
    resolver: zodResolver(issueSchema),
    defaultValues: { needsCustomerConfirmation: false },
  });
  const acceptForm = useForm<AcceptValues>({
    resolver: zodResolver(acceptSchema),
    defaultValues: { acceptedBy: '' },
  });
  const rejectForm = useForm<RejectValues>({
    resolver: zodResolver(rejectSchema),
    defaultValues: { reason: '', cancelDevices: false },
  });
  const newVersionForm = useForm<NewVersionValues>({
    resolver: zodResolver(newVersionSchema),
    defaultValues: { quotationType: 'ADDITIONAL', reason: '', editItems: false, items: [{ ...EMPTY_ITEM }] },
  });
  const editItemsChecked = newVersionForm.watch('editItems');

  const editMutation = useMutation({
    mutationFn: (values: EditValues) =>
      quotationsApi.update(quotationId, {
        validUntil: values.validUntil || undefined,
        items: values.items.map((item) => ({
          repairCaseDeviceId: item.repairCaseDeviceId || undefined,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
        version: quotation?.version ?? 0,
      }),
    onSuccess: () => {
      feedback.success('草稿已更新');
      setDialog(null);
      invalidate();
    },
  });

  const issueMutation = useMutation({
    mutationFn: (values: IssueValues) => quotationsApi.issue(quotationId, values),
    onSuccess: () => {
      feedback.success('報價單已送出');
      setDialog(null);
      invalidate();
    },
  });

  const sendConfirmMutation = useMutation({
    mutationFn: () => quotationsApi.sendForConfirmation(quotationId),
    onSuccess: () => {
      feedback.success('已轉為待客戶確認');
      invalidate();
    },
    onError: feedbackApiError,
  });

  const acceptMutation = useMutation({
    mutationFn: (values: AcceptValues) => quotationsApi.accept(quotationId, values),
    onSuccess: () => {
      feedback.success('已登錄客戶接受');
      setDialog(null);
      invalidate();
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (values: RejectValues) => quotationsApi.reject(quotationId, values),
    onSuccess: () => {
      feedback.success('已登錄客戶拒絕');
      setDialog(null);
      invalidate();
    },
  });

  const newVersionMutation = useMutation({
    mutationFn: (values: NewVersionValues) =>
      quotationsApi.newVersion(quotationId, {
        quotationType: values.quotationType,
        reason: values.reason,
        items: values.editItems
          ? values.items.map((item) => ({
              repairCaseDeviceId: item.repairCaseDeviceId || undefined,
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
            }))
          : undefined,
      }),
    onSuccess: () => {
      feedback.success('已建立新版本');
      setDialog(null);
      invalidate();
    },
  });

  if (isLoading || !quotation) {
    return (
      <RequirePermission code={PERM.QuotationView}>
        <p className="py-16 text-center text-sm text-muted-foreground">
          {isLoading ? '載入中…' : '找不到此報價單'}
        </p>
      </RequirePermission>
    );
  }

  const q: Quotation = quotation;
  const current = q.currentVersion;
  const versions = [...(q.versions ?? [])].sort((a, b) => b.versionNo - a.versionNo);
  const isDraft = q.status === 'Draft';
  const canDecide = q.status === 'Issued' || q.status === 'WaitingCustomer';

  return (
    <RequirePermission code={PERM.QuotationView}>
      <PageHeader
        title={`報價單 ${q.quotationNo}`}
        description="版本化報價（AC-007／AC-008）"
        actions={
          <>
            <Button variant="ghost" onClick={() => router.push('/quotations')}>
              <ArrowLeft className="h-4 w-4" />
              返回列表
            </Button>
            {isDraft ? (
              <PermissionGate code={PERM.QuotationEdit}>
                <Button
                  variant="outline"
                  onClick={() => {
                    editForm.reset({
                      validUntil: q.validUntil?.slice(0, 10) ?? '',
                      items: versionItemsToForm(current),
                    });
                    setDialog('edit');
                  }}
                >
                  <Pencil className="h-4 w-4" />
                  編輯草稿
                </Button>
              </PermissionGate>
            ) : null}
            {isDraft ? (
              <PermissionGate code={PERM.QuotationSubmit}>
                <Button
                  onClick={() => {
                    issueForm.reset({ needsCustomerConfirmation: false });
                    setDialog('issue');
                  }}
                >
                  <Send className="h-4 w-4" />
                  送出
                </Button>
              </PermissionGate>
            ) : null}
            {q.status === 'Issued' ? (
              <PermissionGate code={PERM.QuotationSubmit}>
                <Button variant="outline" onClick={() => setDialog('sendConfirm')}>
                  轉待客戶確認
                </Button>
              </PermissionGate>
            ) : null}
            {canDecide ? (
              <PermissionGate code={PERM.QuotationApprove}>
                <Button
                  onClick={() => {
                    acceptForm.reset({ acceptedBy: '' });
                    setDialog('accept');
                  }}
                >
                  客戶接受
                </Button>
              </PermissionGate>
            ) : null}
            {canDecide ? (
              <PermissionGate code={PERM.QuotationApprove}>
                <Button
                  variant="destructive"
                  onClick={() => {
                    rejectForm.reset({ reason: '', cancelDevices: false });
                    setDialog('reject');
                  }}
                >
                  客戶拒絕
                </Button>
              </PermissionGate>
            ) : null}
            {!isDraft ? (
              <PermissionGate code={PERM.QuotationCreate}>
                <Button
                  variant="outline"
                  onClick={() => {
                    newVersionForm.reset({
                      quotationType: 'ADDITIONAL',
                      reason: '',
                      editItems: false,
                      items: versionItemsToForm(current),
                    });
                    setDialog('newVersion');
                  }}
                >
                  <Plus className="h-4 w-4" />
                  新版本
                </Button>
              </PermissionGate>
            ) : null}
          </>
        }
      />

      {/* ---- Header card ---- */}
      <Card className="mt-4">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-base">報價資訊</CardTitle>
          <EnumBadge value={q.status} labels={QUOTATION_STATUS_LABELS} tones={QUOTATION_STATUS_TONES} />
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">送修案件</dt>
              <dd className="text-sm">
                {q.repairCaseId ? (
                  <Link href={`/repair-cases/${q.repairCaseId}`} className="font-medium text-primary hover:underline">
                    {q.repairReceiptNo || '查看案件'}
                  </Link>
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">客戶</dt>
              <dd className="text-sm">{q.customerName || repairCase?.customerName || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">目前版本</dt>
              <dd className="text-sm">v{q.currentVersionNo}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">有效期限</dt>
              <dd className="text-sm">{formatDate(q.validUntil)}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-muted-foreground">含稅總額（AC-008）</dt>
              <dd className="text-2xl font-bold text-primary">{formatMoney(current?.grossAmount ?? q.grossAmount)}</dd>
              <p className="text-xs text-muted-foreground">
                未稅 {formatMoney(current?.netAmount)} ＋ 稅額 {formatMoney(current?.taxAmount)}
              </p>
            </div>
            {q.acceptedAt || q.acceptedBy ? (
              <div className="col-span-2">
                <dt className="text-xs text-muted-foreground">客戶接受</dt>
                <dd className="text-sm">
                  {q.acceptedBy || '—'}（{formatDateTime(q.acceptedAt)}）
                </dd>
              </div>
            ) : null}
          </dl>
        </CardContent>
      </Card>

      {/* ---- Current version items ---- */}
      <Card className="mt-4">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-base">
            目前版本項目（v{current?.versionNo ?? q.currentVersionNo}）
          </CardTitle>
          {current?.locked ? (
            <Badge variant="muted">
              <Lock className="mr-1 h-3 w-3" />
              已鎖定
            </Badge>
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>設備</TableHead>
                  <TableHead>項目說明</TableHead>
                  <TableHead className="text-right">數量</TableHead>
                  <TableHead className="text-right">單價</TableHead>
                  <TableHead className="text-right">金額</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(current?.items ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-16 text-center text-muted-foreground">
                      尚無項目
                    </TableCell>
                  </TableRow>
                ) : (
                  (current?.items ?? []).map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.deviceSerial || '—'}</TableCell>
                      <TableCell>{item.description}</TableCell>
                      <TableCell className="text-right">{formatNumber(item.quantity)}</TableCell>
                      <TableCell className="text-right">{formatMoney(item.unitPrice)}</TableCell>
                      <TableCell className="text-right font-medium">{formatMoney(item.amount)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* ---- Version history ---- */}
      <Card className="mt-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">版本歷程</CardTitle>
        </CardHeader>
        <CardContent>
          {versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">尚無版本紀錄</p>
          ) : (
            <ol className="space-y-3">
              {versions.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center gap-2 rounded-md border p-3 text-sm">
                  <span className="font-semibold">v{v.versionNo}</span>
                  <EnumBadge value={v.quotationType} labels={QUOTATION_TYPE_LABELS} tones={QUOTATION_TYPE_TONES} />
                  <EnumBadge value={v.status} labels={QUOTATION_STATUS_LABELS} tones={QUOTATION_STATUS_TONES} />
                  {v.locked ? (
                    <Badge variant="muted">
                      <Lock className="mr-1 h-3 w-3" />
                      已鎖定
                    </Badge>
                  ) : null}
                  <span className="text-muted-foreground">
                    含稅 <span className="font-medium text-foreground">{formatMoney(v.grossAmount)}</span>
                    （未稅 {formatMoney(v.netAmount)} ／ 稅額 {formatMoney(v.taxAmount)}）
                  </span>
                  {v.issuedAt ? (
                    <span className="text-xs text-muted-foreground">送出：{formatDateTime(v.issuedAt)}</span>
                  ) : null}
                  {v.reason ? <span className="w-full text-xs text-muted-foreground">原因：{v.reason}</span> : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {/* ---- Dialogs ---- */}
      <FormDialog
        open={dialog === 'edit'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="編輯草稿"
        formId="quotation-edit-form"
        submitting={editMutation.isPending}
        className="max-w-3xl"
      >
        <Form {...editForm}>
          <form
            id="quotation-edit-form"
            onSubmit={editForm.handleSubmit(async (values) => {
              try {
                await editMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(editForm, err);
              }
            })}
            className="space-y-4"
          >
            <FormField
              control={editForm.control}
              name="validUntil"
              render={({ field }) => (
                <FormItem className="max-w-xs">
                  <FormLabel>有效期限</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <QuotationItemsEditor
              form={editForm as unknown as UseFormReturn<QuotationItemsFormShape>}
              devices={repairCase?.devices ?? []}
            />
            {editForm.formState.errors.root ? (
              <p className="text-sm text-destructive">{editForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      <FormDialog
        open={dialog === 'issue'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="送出報價單"
        formId="quotation-issue-form"
        submitLabel="送出"
        submitting={issueMutation.isPending}
      >
        <Form {...issueForm}>
          <form
            id="quotation-issue-form"
            onSubmit={issueForm.handleSubmit(async (values) => {
              try {
                await issueMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(issueForm, err);
              }
            })}
            className="space-y-4"
          >
            <FormField
              control={issueForm.control}
              name="needsCustomerConfirmation"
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
                      需客戶確認（送出後轉入「待客戶確認」）
                    </label>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {issueForm.formState.errors.root ? (
              <p className="text-sm text-destructive">{issueForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      <ConfirmDialog
        open={dialog === 'sendConfirm'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="轉待客戶確認"
        description={`確定要將報價單「${q.quotationNo}」轉為待客戶確認嗎？`}
        confirmLabel="轉出"
        onConfirm={async () => {
          // Errors surface via the mutation's onError toast.
          await sendConfirmMutation.mutateAsync().catch(() => undefined);
          setDialog(null);
        }}
      />

      <FormDialog
        open={dialog === 'accept'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="客戶接受"
        formId="quotation-accept-form"
        submitLabel="登錄接受"
        submitting={acceptMutation.isPending}
      >
        <Form {...acceptForm}>
          <form
            id="quotation-accept-form"
            onSubmit={acceptForm.handleSubmit(async (values) => {
              try {
                await acceptMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(acceptForm, err);
              }
            })}
            className="space-y-4"
          >
            <FormField
              control={acceptForm.control}
              name="acceptedBy"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>接受人</FormLabel>
                  <FormControl>
                    <Input autoFocus placeholder="客戶窗口姓名" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {acceptForm.formState.errors.root ? (
              <p className="text-sm text-destructive">{acceptForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      <FormDialog
        open={dialog === 'reject'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="客戶拒絕"
        description="登錄客戶拒絕此報價，屬高風險操作。"
        formId="quotation-reject-form"
        submitLabel="登錄拒絕"
        submitVariant="destructive"
        submitting={rejectMutation.isPending}
      >
        <Form {...rejectForm}>
          <form
            id="quotation-reject-form"
            onSubmit={rejectForm.handleSubmit(async (values) => {
              try {
                await rejectMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(rejectForm, err);
              }
            })}
            className="space-y-4"
          >
            <FormField
              control={rejectForm.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>拒絕原因</FormLabel>
                  <FormControl>
                    <Textarea rows={3} autoFocus {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={rejectForm.control}
              name="cancelDevices"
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
                      同時取消相關設備維修
                    </label>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {rejectForm.formState.errors.root ? (
              <p className="text-sm text-destructive">{rejectForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      <FormDialog
        open={dialog === 'newVersion'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
        title="建立新版本"
        formId="quotation-new-version-form"
        submitLabel="建立版本"
        submitting={newVersionMutation.isPending}
        className="max-w-3xl"
      >
        <Form {...newVersionForm}>
          <form
            id="quotation-new-version-form"
            onSubmit={newVersionForm.handleSubmit(async (values) => {
              try {
                await newVersionMutation.mutateAsync(values);
              } catch (err) {
                applyServerErrors(newVersionForm, err);
              }
            })}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={newVersionForm.control}
                name="quotationType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>版本類型</FormLabel>
                    <FormControl>
                      <Select {...field}>
                        <option value="ADDITIONAL">追加</option>
                        <option value="ADJUSTMENT">調整</option>
                      </Select>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={newVersionForm.control}
                name="reason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>原因</FormLabel>
                    <FormControl>
                      <Input autoFocus {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={newVersionForm.control}
              name="editItems"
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
                      同時修改項目（未勾選時沿用目前版本項目）
                    </label>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {editItemsChecked ? (
              <QuotationItemsEditor
                form={newVersionForm as unknown as UseFormReturn<QuotationItemsFormShape>}
                devices={repairCase?.devices ?? []}
              />
            ) : null}
            {newVersionForm.formState.errors.root ? (
              <p className="text-sm text-destructive">{newVersionForm.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>
    </RequirePermission>
  );
}
