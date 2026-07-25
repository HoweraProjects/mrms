'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';

import { PageHeader } from '@/components/common/PageHeader';
import { RequirePermission } from '@/components/common/RequirePermission';
import { EnumBadge } from '@/components/common/StatusBadge';
import { AttachmentPanel } from '@/components/feature/AttachmentPanel';
import { WarrantyBadge } from '@/components/feature/WarrantyBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { devicesMasterApi } from '@/lib/api/devices-master';
import { queryKeys } from '@/lib/query-keys';
import { formatDate } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import {
  DEVICE_REPAIR_STATUS_LABELS,
  DEVICE_REPAIR_STATUS_TONES,
} from '@/lib/enums';
import type {
  DeviceHistoryRow,
  DeviceMasterRow,
} from '@/components/feature/backend-types';

const RESOURCE = 'devices-master';

function InfoItem({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{value ?? '—'}</dd>
    </div>
  );
}

export default function DeviceMasterDetailPage() {
  const params = useParams<{ id: string }>();
  const deviceId = params.id;
  const router = useRouter();

  const { data: device, isLoading } = useQuery({
    queryKey: queryKeys.detail(RESOURCE, deviceId),
    queryFn: async () => (await devicesMasterApi.get(deviceId)) as unknown as DeviceMasterRow,
    enabled: Boolean(deviceId),
  });

  const { data: history, isLoading: historyLoading } = useQuery({
    queryKey: [RESOURCE, 'history', deviceId],
    queryFn: async () =>
      (await devicesMasterApi.history(deviceId)) as unknown as DeviceHistoryRow[],
    enabled: Boolean(deviceId),
  });

  if (isLoading) {
    return <p className="py-16 text-center text-sm text-muted-foreground">載入中…</p>;
  }

  if (!device) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-muted-foreground">找不到設備資料</p>
        <Button variant="outline" className="mt-4" onClick={() => router.push('/master/devices')}>
          <ArrowLeft className="h-4 w-4" />
          返回設備主檔
        </Button>
      </div>
    );
  }

  return (
    <RequirePermission code={PERM.MasterDataView}>
      <PageHeader
        title={`設備 ${device.serialNumber}`}
        description={device.productName ?? undefined}
        actions={
          <Button variant="outline" onClick={() => router.push('/master/devices')}>
            <ArrowLeft className="h-4 w-4" />
            返回列表
          </Button>
        }
      />

      {/* ---- Info card ---- */}
      <Card className="mt-4">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-base">設備資訊</CardTitle>
          <div className="flex items-center gap-2">
            <WarrantyBadge warrantyEnd={device.warrantyEnd} />
            {device.isActive === false ? (
              <Badge variant="muted">停用</Badge>
            ) : (
              <Badge variant="success">啟用</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <InfoItem label="產品" value={device.productName || '—'} />
            <InfoItem label="客戶" value={device.customerName || '—'} />
            <InfoItem label="位置" value={device.location || '—'} />
            <InfoItem label="購買日期" value={formatDate(device.purchasedDate)} />
            <InfoItem
              label="保固期間"
              value={`${formatDate(device.warrantyStart)} ～ ${formatDate(device.warrantyEnd)}`}
            />
            <InfoItem label="備註" value={device.note || '—'} />
          </dl>
        </CardContent>
      </Card>

      {/* ---- Repair history (設備履歷) ---- */}
      <Card className="mt-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">維修履歷</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>送修單號</TableHead>
                  <TableHead>收件日期</TableHead>
                  <TableHead>客戶</TableHead>
                  <TableHead>維修狀態</TableHead>
                  <TableHead>故障原因</TableHead>
                  <TableHead>維修結果</TableHead>
                  <TableHead>實際完修日</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {historyLoading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-16 text-center text-muted-foreground">
                      載入中…
                    </TableCell>
                  </TableRow>
                ) : (history ?? []).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="h-16 text-center text-muted-foreground">
                      尚無維修紀錄
                    </TableCell>
                  </TableRow>
                ) : (
                  (history ?? []).map((h) => (
                    <TableRow key={h.repairCaseDeviceId}>
                      <TableCell>
                        <Link
                          href={`/repair-cases/${h.repairCaseId}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {h.repairReceiptNo}
                        </Link>
                      </TableCell>
                      <TableCell>{formatDate(h.receivedDate)}</TableCell>
                      <TableCell>{h.customerName || '—'}</TableCell>
                      <TableCell>
                        <EnumBadge
                          value={h.repairStatus}
                          labels={DEVICE_REPAIR_STATUS_LABELS}
                          tones={DEVICE_REPAIR_STATUS_TONES}
                        />
                      </TableCell>
                      <TableCell className="max-w-48 truncate">{h.failureCause || '—'}</TableCell>
                      <TableCell className="max-w-48 truncate">{h.repairResult || '—'}</TableCell>
                      <TableCell>{formatDate(h.actualCompletionDate)}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* ---- Attachments (§16) ---- */}
      <AttachmentPanel entityType="DEVICE" entityId={deviceId} className="mt-4" />
    </RequirePermission>
  );
}
