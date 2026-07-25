'use client';

import { Fragment, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  FileUp,
  History,
  Paperclip,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';

import { FormDialog } from '@/components/common/FormDialog';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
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
import { apiGet } from '@/lib/api/client';
import { attachmentsApi } from '@/lib/api/attachments';
import { useAuth } from '@/lib/auth/AuthContext';
import { feedback, feedbackApiError } from '@/lib/feedback';
import { formatDateTime } from '@/lib/format';
import { cn, downloadBlob } from '@/lib/utils';
import {
  DOCUMENT_TYPE_LABELS,
  type AttachmentRow,
} from './backend-types';

/** entityType → permission module (SRS §16 module mapping). */
const ENTITY_MODULE: Record<string, string> = {
  CUSTOMER: 'CustomerContract',
  CONTRACT: 'CustomerContract',
  DEVICE: 'MasterData',
  REPAIR_CASE: 'RepairCase',
  REPAIR_DEVICE: 'DeviceRepair',
  QUOTATION: 'Quotation',
  OUTSOURCING: 'Outsourcing',
  SPARE: 'SpareReplacement',
};

const uploadSchema = z.object({
  documentType: z.enum(['GENERAL', 'REPORT', 'PHOTO', 'SIGNED_RECEIPT']),
  displayName: z.string().max(200).optional().or(z.literal('')),
  confidential: z.boolean(),
  watermarkOnDownload: z.boolean(),
});
type UploadValues = z.infer<typeof uploadSchema>;

const UPLOAD_EMPTY: UploadValues = {
  documentType: 'GENERAL',
  displayName: '',
  confidential: false,
  watermarkOnDownload: false,
};

const UPLOAD_FORM_ID = 'attachment-upload-form';

function formatSize(bytes: number | null | undefined): string {
  if (bytes == null || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface AttachmentPanelProps {
  entityType: string;
  entityId: string;
  className?: string;
}

/**
 * Attachment section (§16): list / upload / new-version / download /
 * soft-delete + restore with版本 history. Embed on any entity detail page.
 */
export function AttachmentPanel({ entityType, entityId, className }: AttachmentPanelProps) {
  const { has } = useAuth();
  const qc = useQueryClient();

  const moduleName = ENTITY_MODULE[entityType] ?? 'MasterData';
  const canUpload = has(`${moduleName}.Upload`);
  const canDownload = has(`${moduleName}.Download`) || has(`${moduleName}.View`);

  const [showDeleted, setShowDeleted] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [deleting, setDeleting] = useState<AttachmentRow | null>(null);
  const [versionTarget, setVersionTarget] = useState<string | null>(null);
  const versionInputRef = useRef<HTMLInputElement>(null);

  const queryKey = ['attachments', entityType, entityId, showDeleted] as const;
  const { data: attachments, isLoading } = useQuery({
    queryKey,
    queryFn: () =>
      apiGet<AttachmentRow[]>('/attachments', {
        entityType,
        entityId,
        includeDeleted: showDeleted,
      }),
    enabled: Boolean(entityId),
  });

  function invalidate() {
    qc.invalidateQueries({ queryKey: ['attachments', entityType, entityId] });
  }

  const form = useForm<UploadValues>({
    resolver: zodResolver(uploadSchema),
    defaultValues: UPLOAD_EMPTY,
  });

  const uploadMutation = useMutation({
    mutationFn: (values: UploadValues & { file: File }) =>
      attachmentsApi.upload({
        entityType,
        entityId,
        documentType: values.documentType,
        displayName: values.displayName || undefined,
        confidential: values.confidential,
        watermarkOnDownload: values.watermarkOnDownload,
        file: values.file,
      }),
    onSuccess: () => {
      invalidate();
      feedback.success('附件已上傳');
      setUploadOpen(false);
    },
    onError: feedbackApiError,
  });

  const versionMutation = useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) =>
      attachmentsApi.uploadVersion(id, entityType, file),
    onSuccess: () => {
      invalidate();
      feedback.success('已上傳新版本');
    },
    onError: feedbackApiError,
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => attachmentsApi.remove(id, entityType),
    onSuccess: () => {
      invalidate();
      feedback.success('附件已刪除（可於「已刪除視圖」復原）');
    },
    onError: feedbackApiError,
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => attachmentsApi.restore(id, entityType),
    onSuccess: () => {
      invalidate();
      feedback.success('附件已復原');
    },
    onError: feedbackApiError,
  });

  async function onDownload(row: AttachmentRow) {
    try {
      const blob = await attachmentsApi.download(row.id, entityType);
      downloadBlob(blob, row.fileName || row.displayName || 'attachment');
      feedback.success('已開始下載');
    } catch (err) {
      feedbackApiError(err);
    }
  }

  function openUpload() {
    form.reset(UPLOAD_EMPTY);
    setUploadFile(null);
    setFileError('');
    setUploadOpen(true);
  }

  function onSubmitUpload(values: UploadValues) {
    if (!uploadFile) {
      setFileError('請選擇檔案');
      return;
    }
    uploadMutation.mutate({ ...values, file: uploadFile });
  }

  function pickNewVersion(id: string) {
    setVersionTarget(id);
    versionInputRef.current?.click();
  }

  const rows = attachments ?? [];

  return (
    <Card className={cn(className)}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between space-y-0 gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Paperclip className="h-4 w-4" />
          附件
        </CardTitle>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={showDeleted}
              onChange={(e) => setShowDeleted(e.target.checked)}
            />
            已刪除視圖
          </label>
          {canUpload ? (
            <Button size="sm" onClick={openUpload}>
              <Upload className="h-4 w-4" />
              上傳附件
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        {/* Hidden input for per-row 上傳新版 */}
        <input
          ref={versionInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && versionTarget) {
              versionMutation.mutate({ id: versionTarget, file });
            }
            e.target.value = '';
            setVersionTarget(null);
          }}
        />

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>名稱</TableHead>
                <TableHead>類型</TableHead>
                <TableHead className="w-16">版本</TableHead>
                <TableHead>大小</TableHead>
                <TableHead>更新時間</TableHead>
                <TableHead>標記</TableHead>
                <TableHead className="w-48 text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-16 text-center text-muted-foreground">
                    載入中…
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-16 text-center text-muted-foreground">
                    尚無附件
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <Fragment key={row.id}>
                    <TableRow className={row.deleted ? 'opacity-60' : undefined}>
                      <TableCell className="font-medium">
                        {row.displayName || row.fileName}
                        {row.deleted ? (
                          <Badge variant="destructive" className="ml-2">已刪除</Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">
                          {DOCUMENT_TYPE_LABELS[row.documentType] ?? row.documentType}
                        </Badge>
                      </TableCell>
                      <TableCell>v{row.currentVersionNo}</TableCell>
                      <TableCell>{formatSize(row.sizeBytes)}</TableCell>
                      <TableCell>{formatDateTime(row.updatedAt)}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {row.confidential ? <Badge variant="warning">機密</Badge> : null}
                          {row.watermarkOnDownload ? <Badge variant="info">浮水印</Badge> : null}
                          {!row.confidential && !row.watermarkOnDownload ? (
                            <span className="text-muted-foreground">—</span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          {canDownload && !row.deleted ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onDownload(row)}
                              title="下載"
                            >
                              <Download className="h-4 w-4" />
                              下載
                            </Button>
                          ) : null}
                          {canUpload && !row.deleted ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => pickNewVersion(row.id)}
                              disabled={versionMutation.isPending}
                              title="上傳新版"
                            >
                              <FileUp className="h-4 w-4" />
                              新版
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setExpanded((prev) => ({ ...prev, [row.id]: !prev[row.id] }))
                            }
                            title="版本歷程"
                          >
                            <History className="h-4 w-4" />
                            版本
                          </Button>
                          {canUpload && !row.deleted ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:text-destructive"
                              onClick={() => setDeleting(row)}
                              title="刪除"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          ) : null}
                          {canUpload && row.deleted ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => restoreMutation.mutate(row.id)}
                              disabled={restoreMutation.isPending}
                              title="復原"
                            >
                              <RotateCcw className="h-4 w-4" />
                              復原
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                    {expanded[row.id] ? (
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableCell colSpan={7}>
                          {(row.versions ?? []).length === 0 ? (
                            <p className="py-1 text-sm text-muted-foreground">無版本紀錄</p>
                          ) : (
                            <ul className="space-y-1 py-1 text-sm">
                              {(row.versions ?? [])
                                .slice()
                                .sort((a, b) => b.versionNo - a.versionNo)
                                .map((v) => (
                                  <li key={v.id} className="flex flex-wrap items-center gap-3">
                                    <Badge variant={v.versionNo === row.currentVersionNo ? 'default' : 'outline'}>
                                      v{v.versionNo}
                                    </Badge>
                                    <span className="font-medium">{v.fileName}</span>
                                    <span className="text-muted-foreground">{formatSize(v.sizeBytes)}</span>
                                    <span className="text-muted-foreground">{formatDateTime(v.createdAt)}</span>
                                  </li>
                                ))}
                            </ul>
                          )}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </Fragment>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      {/* ---- Upload dialog ---- */}
      <FormDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        title="上傳附件"
        formId={UPLOAD_FORM_ID}
        submitLabel="上傳"
        submitting={uploadMutation.isPending}
      >
        <Form {...form}>
          <form
            id={UPLOAD_FORM_ID}
            onSubmit={form.handleSubmit(onSubmitUpload)}
            className="grid grid-cols-1 gap-4"
          >
            <div>
              <label className="mb-2 block text-sm font-medium">檔案</label>
              <Input
                type="file"
                onChange={(e) => {
                  setUploadFile(e.target.files?.[0] ?? null);
                  setFileError('');
                }}
              />
              {fileError ? <p className="mt-1 text-sm text-destructive">{fileError}</p> : null}
            </div>
            <FormField
              control={form.control}
              name="documentType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>文件類型</FormLabel>
                  <FormControl>
                    <Select {...field}>
                      {Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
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
              name="displayName"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>顯示名稱（選填）</FormLabel>
                  <FormControl>
                    <Input placeholder="未填則使用檔名" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex flex-wrap gap-6">
              <FormField
                control={form.control}
                name="confidential"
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
                        機密文件
                      </label>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="watermarkOnDownload"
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
                        下載時加浮水印
                      </label>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            {form.formState.errors.root ? (
              <p className="text-sm text-destructive">{form.formState.errors.root.message}</p>
            ) : null}
          </form>
        </Form>
      </FormDialog>

      {/* ---- Delete confirm (soft delete) ---- */}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="刪除附件"
        description={`確定要刪除附件「${deleting?.displayName || deleting?.fileName || ''}」嗎？（軟刪除，可於「已刪除視圖」復原）`}
        confirmLabel="刪除"
        variant="destructive"
        onConfirm={async () => {
          if (deleting) await removeMutation.mutateAsync(deleting.id).catch(() => undefined);
          setDeleting(null);
        }}
      />
    </Card>
  );
}
