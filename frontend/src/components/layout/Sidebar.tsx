'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { NAV_GROUPS, type NavGroup } from './nav-config';
import { useAuth } from '@/lib/auth/AuthContext';
import { cn } from '@/lib/utils';

function visibleItems(group: NavGroup, has: (code: string) => boolean) {
  return group.items.filter((item) => !item.requires || has(item.requires));
}

export function Sidebar({ className }: { className?: string }) {
  const pathname = usePathname();
  const { has } = useAuth();

  const groups = NAV_GROUPS.map((group) => ({
    group,
    items: visibleItems(group, has),
  })).filter((g) => g.items.length > 0);

  return (
    <nav className={cn('flex flex-col gap-6 p-4', className)} aria-label="主導覽">
      <div className="px-2">
        <span className="text-lg font-bold tracking-tight">維護維修管理系統</span>
      </div>
      {groups.map(({ group, items }) => (
        <div key={group.label} className="space-y-1">
          <p className="px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {group.label}
          </p>
          <ul className="space-y-0.5">
            {items.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground',
                      item.placeholder && 'opacity-70',
                    )}
                  >
                    {Icon ? <Icon className="h-4 w-4 shrink-0" /> : null}
                    <span className="truncate">{item.label}</span>
                    {item.placeholder ? (
                      <span className="ml-auto rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        即將推出
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
