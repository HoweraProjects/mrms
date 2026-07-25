import {
  ArrowLeftRight,
  Building2,
  ClipboardList,
  Factory,
  FileSignature,
  FileText,
  HardDrive,
  LayoutDashboard,
  Package,
  PackageOpen,
  ScrollText,
  Send,
  Settings,
  Shield,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

import { PERM } from '@/lib/permissions';

export interface NavItem {
  label: string;
  href: string;
  icon?: LucideIcon;
  /** Required permission code; item hidden when the user lacks it. */
  requires?: string;
  /** Marks a not-yet-built area (rendered but visually muted). */
  placeholder?: boolean;
}

export interface NavGroup {
  label: string;
  icon?: LucideIcon;
  items: NavItem[];
  /** Show the group only if the user has at least one visible item. */
  requiresAny?: string[];
}

/** Sidebar navigation — final information architecture (SRS v3.1.5). */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: '總覽',
    items: [
      { label: '儀表板', href: '/dashboard', icon: LayoutDashboard, requires: PERM.DashboardView },
    ],
  },
  {
    label: '送修管理',
    items: [
      { label: '送修案件', href: '/repair-cases', icon: ClipboardList, requires: PERM.RepairCaseView },
      { label: '設備維修', href: '/repair-devices', icon: Wrench, requires: PERM.DeviceRepairView },
    ],
  },
  {
    label: '報價管理',
    items: [
      { label: '報價單', href: '/quotations', icon: FileText, requires: PERM.QuotationView },
    ],
  },
  {
    label: '委外管理',
    items: [
      { label: '委外單', href: '/outsourcing', icon: Send, requires: PERM.OutsourcingView },
    ],
  },
  {
    label: '備品／替換',
    items: [
      { label: '備品庫', href: '/spares', icon: PackageOpen, requires: PERM.SpareView },
      { label: '借出紀錄', href: '/spare-loans', icon: ArrowLeftRight, requires: PERM.SpareView },
    ],
  },
  {
    label: '客戶與合約',
    items: [
      { label: '客戶', href: '/master/customers', icon: Users, requires: PERM.CustomerContractView },
      { label: '合約', href: '/contracts', icon: FileSignature, requires: PERM.CustomerContractView },
    ],
  },
  {
    label: '主檔',
    requiresAny: [PERM.MasterDataView, PERM.OutsourcingView],
    items: [
      { label: '產品', href: '/master/products', icon: Package, requires: PERM.MasterDataView },
      { label: '設備主檔', href: '/master/devices', icon: HardDrive, requires: PERM.MasterDataView },
      { label: '委外廠商', href: '/master/vendors', icon: Factory, requires: PERM.OutsourcingView },
    ],
  },
  {
    label: '系統管理',
    requiresAny: [PERM.PermissionView],
    items: [
      { label: '使用者', href: '/admin/users', icon: Users, requires: PERM.PermissionView },
      { label: '部門', href: '/admin/departments', icon: Building2, requires: PERM.PermissionView },
      { label: '角色', href: '/admin/roles', icon: Shield, requires: PERM.PermissionView },
      { label: '系統參數', href: '/admin/system-params', icon: Settings, requires: PERM.PermissionView },
    ],
  },
  {
    label: '稽核',
    items: [
      { label: '稽核紀錄', href: '/audit-logs', icon: ScrollText, requires: PERM.AuditLogView },
    ],
  },
];
