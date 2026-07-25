'use client';

import { useState, type ReactNode } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pencil } from 'lucide-react';

import { PageHeader } from '@/components/common/PageHeader';
import { RequirePermission } from '@/components/common/RequirePermission';
import { PermissionGate } from '@/components/common/PermissionGate';
import { FormDialog } from '@/components/common/FormDialog';
import { EnumBadge } from '@/components/common/StatusBadge';
import { AttachmentPanel } from '@/components/feature/AttachmentPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { contractsApi, type ContractBody } from '@/lib/api/contracts';
import { queryKeys } from '@/lib/query-keys';
import { applyServerErrors } from '@/lib/form-errors';
import { feedback } from '@/lib/feedback';
import { formatDate, formatDateTime } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import {
  CONTRACT_STATUS_LABELS,
  CONTRACT_STATUS_TONES,
  type ContractStatus,
} from '@/lib/enums';
import type { ContractDetail } from '@/components/feature/backend-types';

const RESOURCE = 'contracts';

const editSchema = z.object({
  name: z.string().min(1, '請輸入合約名稱').max(200),
  status: z.enum(['Draft', 'Active', 'Expired', 'Terminated']),
  startDate: z.string().optional().or(z.literal('')),
  endDate: z.string().optional().or(z.literal('')),
  note: z.string().max(500).optional().or(z.literal('')),
  coverageSummary: z.string().max(2000).optional().or(z.literal('')),
  terms: z.string().max(4000).optional().or(z.literal('')),
  changeReason: z.string().max(500).optional().or(z.literal('')),
});
type EditValues = z.infer<typeof editSchema>;

const EDIT_FORM_ID = 'contract-edit-form';

function InfoItem({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{value ?? '—'}</dd>
    </div>
  );
}

export default function ContractDetailPage() {
  const params = useParams<{ id: string }>();
  const contractId = params.id;
  const router = useRouter();
  const qc = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.detail(RESOURCE, contractId),
    queryFn: async () => (await contractsApi.get(contractId)) as unknown as ContractDetail,
    enabled: Boolean(contractId),
  });

  const contract = data;
  const versions = (contract?.versions ?? [])
    .slice()
    .sort((a, b) => b.versionNo - a.versionNo);
  const currentVersion = versions.find((v) => v.versionNo === contract?.currentVersionNo);

  const form = useForm<EditValues>({ resolver: zodResolver(editSchema) });

  const updateMutation = useMutation({
    mutationFn: (values: EditValues) =>
      contractsApi.update(contractId, {
        name: values.name,
        status: values.status,
        startDate: values.startDate || undefined,
        endDate: values.endDate || undefined,
        note: values.note || undefined,
        coverageSummary: values.coverageSummary || undefined,
        terms: values.terms || undefined,
        changeReason: values.changeReason || undefined,
        version: contract?.version,
      } as ContractBody),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [RESOURCE] });
      feedback.success('合約已更新');
      setEditOpen(false);
    },
  });

  function openEdit() {
    if (!contract) return;
    form.reset({
      name: contract.name ?? '',
      status: contract.status,
      startDate: contract.startDate ?? '',
      endDate: contract.endDate ?? '',
      note: contract.note ?? '',
      coverageSummary: currentVersion?.coverageSummary ?? '',
      terms: currentVersion?.terms ?? '',
      changeReason: '',
    });
    setEditOpen(true);
  }

  async function onSubmit(values: EditValues) {
    try {
      await updateMutation.mutateAsync(values);
    } catch (err) {
      applyServerErrors(form, err);
    }
  }

  if (isLoading) {
    return (
      <p className="py-16 text-center text-sm text-muted-foreground">載入中…</p>
    );
  }

  if (!contract) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-muted-foreground">找不到合約資料</p>
        <Button variant="outline" className="mt-4" onClick={() => router.push('/contracts')}>
          <ArrowLeft className="h-4 w-4" />
          返回合約列表
        </Button>
      </div>
    );
  }

  return (
    <RequirePermission code={PERM.CustomerContractView}>
      <PageHeader
        title={`合約 ${contract.contractNo}`}
        description={contract.name ?? undefined}
        actions={
          <>
            <Button variant="outline" onClick={() => router.push('/contracts')}>
              <ArrowLeft className="h-4 w-4" />
              返回列表
            </Button>
            <PermissionGate code={PERM.CustomerContractEdit}>
              <Button onClick={openEdit}>
                <Pencil className="h-4 w-4" />
                編輯
              </Button>
            </PermissionGate>
          </>
        }
      />

      {/* ---- Info card ---- */}
      <Card className="mt-4">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-base">合約資訊</CardTitle>
          <div className="flex items-center gap-2">
            <EnumBadge
              value={contract.status}
              labels={CONTRACT_STATUS_LABELS}
              tones={CONTRACT_STATUS_TONES}
            />
            <Badge variant="outline">目前版本 v{contract.currentVersionNo}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <InfoItem label="客戶" value={contract.customerName || '—'} />
            <InfoItem label="生效日" value={formatDate(contract.startDate)} />
            <InfoItem label="到期日" value={formatDate(contract.endDate)} />
            <InfoItem
              label="保固／服務範圍摘要"
              value={currentVersion?.coverageSummary || '—'}
            />
            <InfoItem label="合約條款" value={currentVersion?.terms || '—'} />
            <InfoItem label="備註" value={contract.note || '—'} />
          </dl>
        </CardContent>
      </Card>

      {/* ---- Version history timeline (§18.3) ---- */}
      <Card className="mt-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">版本歷程</CardTitle>
        </CardHeader>
        <CardContent>
          {versions.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">尚無版本紀錄</p>
          ) : (
            <ol className="relative space-y-4 border-l pl-6">
              {versions.map((v) => (
                <li key={v.id} className="relative">
                  <span
                    className="absolute -left-[1.85rem] top-1.5 h-3 w-3 rounded-full border-2 border-background bg-primary"
                    aria-hidden
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={v.versionNo === contract.currentVersionNo ? 'default' : 'outline'}>
                      v{v.versionNo}
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {formatDate(v.startDate)} ～ {formatDate(v.endDate)}
                    </span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {formatDateTime(v.createdAt)}
                    </span>
                  </div>
                  {v.coverageSummary ? (
                    <p className="mt-1 text-sm">{v.coverageSummary}</p>
                  ) : null}
                  {v.changeReason ? (
                    <p className="mt-1 text-sm text-muted-foreground">
                      異動原因：{v.changeReason}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      {/* ---- Attachments (§16) ---- */}
      <AttachmentPanel entityType="CONTRACT" entityId={contractId} className="mt-4" />

      {/* ---- Edit dialog ---- */}
      <FormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="編輯合約"
        formId={EDIT_FORM_ID}
        submitting={updateMutation.isPending}
      >
        <Form {...form}>
          <form
            id={EDIT_FORM_ID}
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>合約名稱</FormLabel>
                  <FormControl>
                    <Input autoFocus {...field} />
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
                      {(Object.keys(CONTRACT_STATUS_LABELS) as ContractStatus[]).map((value) => (
                        <option key={value} value={value}>
                          {CONTRACT_STATUS_LABELS[value]}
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
              name="startDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>生效日</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="endDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>到期日</FormLabel>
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
              name="coverageSummary"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>保固／服務範圍摘要</FormLabel>
                  <FormControl>
                    <Textarea rows={3} {...field} />
                  </FormControl>
                  <FormDescription>修改條款或範圍摘要會自動產生新版本。</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="terms"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>合約條款</FormLabel>
                  <FormControl>
                    <Textarea rows={4} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="changeReason"
              render={({ field }) => (
                <FormItem className="sm:col-span-2">
                  <FormLabel>異動原因</FormLabel>
                  <FormControl>
                    <Input {...field} />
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
    </RequirePermission>
  );
}
