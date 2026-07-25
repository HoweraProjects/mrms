'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  ChevronRight,
  Clock,
  FileSignature,
  FileText,
  FileWarning,
  PackageCheck,
  Send,
  Truck,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

import { PageHeader } from '@/components/common/PageHeader';
import { RequirePermission } from '@/components/common/RequirePermission';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { dashboardApi } from '@/lib/api/dashboard';
import { useAuth } from '@/lib/auth/AuthContext';
import { formatMoney, formatNumber } from '@/lib/format';
import { PERM } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type {
  DashboardKpiData,
  DashboardTodo,
} from '@/components/feature/backend-types';
import type { DashboardCards } from '@/types/models';

interface CardDef {
  key: keyof DashboardCards;
  title: string;
  hint: string;
  icon: LucideIcon;
  /** SRS §21.6: KPI cards drill into a filtered list. */
  href: string;
  requires?: string;
  accent: string;
  /** Render the value red (逾期). */
  danger?: boolean;
}

const CARD_DEFS: CardDef[] = [
  {
    key: 'repairing',
    title: '維修中',
    hint: '目前維修中的設備',
    icon: Wrench,
    href: '/repair-devices?status=Repairing',
    requires: PERM.DeviceRepairView,
    accent: 'text-amber-600 bg-amber-50',
  },
  {
    key: 'overdue',
    title: '已逾期',
    hint: '超過預計完修日的設備',
    icon: Clock,
    href: '/repair-devices?overdue=true',
    requires: PERM.DeviceRepairView,
    accent: 'text-red-600 bg-red-50',
    danger: true,
  },
  {
    key: 'completedThisMonth',
    title: '本月完成',
    hint: '本月完修的設備',
    icon: PackageCheck,
    href: '/repair-devices?status=Completed',
    requires: PERM.DeviceRepairView,
    accent: 'text-emerald-600 bg-emerald-50',
  },
  {
    key: 'pendingQuotation',
    title: '待報價',
    hint: '尚未送出的報價單',
    icon: FileText,
    href: '/quotations?status=Draft',
    requires: PERM.QuotationView,
    accent: 'text-purple-600 bg-purple-50',
  },
  {
    key: 'waitingCustomer',
    title: '待客戶確認',
    hint: '等待客戶確認的報價單',
    icon: FileWarning,
    href: '/quotations?status=WaitingCustomer',
    requires: PERM.QuotationView,
    accent: 'text-sky-600 bg-sky-50',
  },
  {
    key: 'outsourcing',
    title: '委外中',
    hint: '委外維修中的設備',
    icon: Send,
    href: '/outsourcing',
    requires: PERM.OutsourcingView,
    accent: 'text-indigo-600 bg-indigo-50',
  },
  {
    key: 'contractsExpiring',
    title: '合約即將到期',
    hint: '30 天內到期的合約',
    icon: FileSignature,
    href: '/contracts?expiringSoon=true',
    requires: PERM.CustomerContractView,
    accent: 'text-amber-600 bg-amber-50',
  },
  {
    key: 'spareLoansOpen',
    title: '備品借出中',
    hint: '尚未歸還的備品',
    icon: ArrowLeftRight,
    href: '/spare-loans?openOnly=true',
    requires: PERM.SpareView,
    accent: 'text-blue-600 bg-blue-50',
  },
  {
    key: 'completedAwaitingDelivery',
    title: '完修待交付',
    hint: '已完修待交還客戶的設備',
    icon: Truck,
    href: '/repair-devices?status=Completed',
    requires: PERM.DeviceRepairView,
    accent: 'text-emerald-600 bg-emerald-50',
  },
];

interface TodoDef {
  key: keyof DashboardTodo;
  label: string;
  href: string;
  danger?: boolean;
}

const TODO_DEFS: TodoDef[] = [
  { key: 'myDevices', label: '我的維修設備', href: '/repair-devices' },
  { key: 'dueWithin3Days', label: '三日內到期', href: '/repair-devices' },
  { key: 'overdue', label: '已逾期', href: '/repair-devices?overdue=true', danger: true },
  { key: 'missingRepairResult', label: '待填維修結果', href: '/repair-devices' },
  {
    key: 'quotesWaitingCustomer',
    label: '待客戶確認報價',
    href: '/quotations?status=WaitingCustomer',
  },
  { key: 'outsourcingAwaitingReturn', label: '委外待回件', href: '/outsourcing' },
  {
    key: 'spareLoansOverdue',
    label: '備品逾期未歸還',
    href: '/spare-loans?openOnly=true',
    danger: true,
  },
  { key: 'contractsExpiring', label: '合約即將到期', href: '/contracts?expiringSoon=true' },
];

function KpiStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold">{value}</p>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, has } = useAuth();

  const { data: cards } = useQuery({
    queryKey: ['dashboard', 'cards'],
    queryFn: () => dashboardApi.cards(),
  });

  const { data: todoRaw } = useQuery({
    queryKey: ['dashboard', 'todo'],
    queryFn: () => dashboardApi.todo(),
  });
  // Backend TodoDto is a keyed object, not the array the shared type declares.
  const todo = todoRaw as unknown as DashboardTodo | undefined;

  const { data: kpiRaw } = useQuery({
    queryKey: ['dashboard', 'kpi'],
    queryFn: () => dashboardApi.kpi(),
  });
  const kpi = kpiRaw as unknown as DashboardKpiData | undefined;

  const visibleCards = CARD_DEFS.filter((c) => !c.requires || has(c.requires));

  return (
    <RequirePermission code={PERM.DashboardView}>
      <PageHeader title="儀表板" description={`歡迎回來，${user?.displayName ?? ''}`} />

      {/* ---- KPI cards row (§21.6, clickable drill-down) ---- */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {visibleCards.map((card) => {
          const Icon = card.icon;
          const value = cards ? cards[card.key] : undefined;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => router.push(card.href)}
              className="rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              aria-label={`${card.title}，前往列表`}
            >
              <Card className="transition-shadow hover:shadow-md">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {card.title}
                  </CardTitle>
                  <span
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-full',
                      card.accent,
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                </CardHeader>
                <CardContent>
                  <div className={cn('text-3xl font-bold', card.danger && 'text-red-600')}>
                    {value == null ? '—' : formatNumber(value)}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{card.hint}</p>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* ---- 我的待辦 ---- */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">我的待辦</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {TODO_DEFS.map((item) => {
                const count = todo ? todo[item.key] : undefined;
                return (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      className="flex items-center justify-between gap-2 py-2.5 text-sm hover:bg-muted/50"
                    >
                      <span>{item.label}</span>
                      <span className="flex items-center gap-1">
                        <span
                          className={cn(
                            'min-w-8 rounded-full bg-muted px-2 py-0.5 text-center text-xs font-semibold',
                            item.danger && (count ?? 0) > 0 && 'bg-red-100 text-red-700',
                          )}
                        >
                          {count == null ? '—' : formatNumber(count)}
                        </span>
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        {/* ---- KPI ---- */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">KPI 統計</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <KpiStat
                label="完修台數"
                value={kpi ? formatNumber(kpi.completedCount) : '—'}
              />
              <KpiStat
                label="平均維修天數"
                value={kpi ? kpi.avgRepairDays.toFixed(1) : '—'}
              />
              <KpiStat
                label="平均維修工時"
                value={kpi ? kpi.avgRepairHours.toFixed(1) : '—'}
              />
              <KpiStat
                label="逾期率"
                value={kpi ? `${(kpi.overdueRate * 100).toFixed(1)}%` : '—'}
              />
              <KpiStat
                label="委外件數"
                value={kpi ? formatNumber(kpi.outsourcingCount) : '—'}
              />
              <KpiStat
                label="委外成本"
                value={kpi ? formatMoney(kpi.outsourcingCost) : '—'}
              />
              <KpiStat
                label="報價總額"
                value={kpi ? formatMoney(kpi.quotationTotal) : '—'}
              />
              <KpiStat
                label="替換台數"
                value={kpi ? formatNumber(kpi.replacementCount) : '—'}
              />
            </div>

            <div>
              <p className="mb-2 text-sm font-medium">各維修人員完修台數</p>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>維修人員</TableHead>
                      <TableHead className="text-right">完修台數</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(kpi?.byEmployee ?? []).length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={2} className="h-16 text-center text-muted-foreground">
                          沒有資料
                        </TableCell>
                      </TableRow>
                    ) : (
                      (kpi?.byEmployee ?? []).map((e) => (
                        <TableRow key={e.employeeId}>
                          <TableCell>{e.employeeName}</TableCell>
                          <TableCell className="text-right">
                            {formatNumber(e.completedCount)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </RequirePermission>
  );
}
