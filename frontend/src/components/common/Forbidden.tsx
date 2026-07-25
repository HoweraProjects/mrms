'use client';

import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';

import { Button } from '@/components/ui/button';

export function Forbidden({
  message = '您沒有存取此頁面的權限。',
}: {
  message?: string;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <ShieldAlert className="h-8 w-8" />
      </div>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">403 — 拒絕存取</h1>
        <p className="text-muted-foreground">{message}</p>
      </div>
      <Button asChild variant="outline">
        <Link href="/dashboard">返回儀表板</Link>
      </Button>
    </div>
  );
}
