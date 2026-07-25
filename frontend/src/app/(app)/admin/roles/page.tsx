'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { PageHeader } from '@/components/common/PageHeader';
import { RequirePermission } from '@/components/common/RequirePermission';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { rolesApi } from '@/lib/api/resources';
import { PERM } from '@/lib/permissions';
import type { Role } from '@/types/models';

/** Group permission codes by their module prefix for display. */
function groupByModule(codes: string[]): Record<string, string[]> {
  const groups: Record<string, string[]> = {};
  for (const code of [...codes].sort()) {
    const moduleName = code.split('.')[0] ?? '其他';
    (groups[moduleName] ??= []).push(code);
  }
  return groups;
}

export default function RolesPage() {
  const query = useQuery({
    queryKey: ['roles', 'read-view'],
    queryFn: () => rolesApi.list({ page: 1, pageSize: 100 }),
  });

  const roles = query.data?.items ?? [];

  return (
    <RequirePermission code={PERM.PermissionView}>
      <PageHeader
        title="角色與權限"
        description="檢視系統角色及其對應權限（唯讀）"
      />

      {query.isLoading ? (
        <p className="text-sm text-muted-foreground">載入中…</p>
      ) : roles.length === 0 ? (
        <p className="text-sm text-muted-foreground">尚無角色資料。</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {roles.map((role) => (
            <RoleCard key={role.id} role={role} />
          ))}
        </div>
      )}
    </RequirePermission>
  );
}

function RoleCard({ role }: { role: Role }) {
  const grouped = useMemo(() => groupByModule(role.permissions ?? []), [role.permissions]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">{role.name}</CardTitle>
          <div className="flex items-center gap-2">
            {role.isSystem ? <Badge variant="outline">系統角色</Badge> : null}
            <Badge variant="secondary">{role.permissions?.length ?? 0} 項權限</Badge>
          </div>
        </div>
        {role.description ? <CardDescription>{role.description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {Object.keys(grouped).length === 0 ? (
          <p className="text-sm text-muted-foreground">未指派任何權限。</p>
        ) : (
          Object.entries(grouped).map(([moduleName, codes]) => (
            <div key={moduleName} className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {moduleName}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {codes.map((code) => (
                  <Badge key={code} variant="muted" className="font-mono text-[11px]">
                    {code.split('.')[1] ?? code}
                  </Badge>
                ))}
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
