'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { useAuth } from '@/lib/auth/AuthContext';
import { ApiRequestError } from '@/lib/api/types';

const schema = z
  .object({
    currentPassword: z.string().min(1, '請輸入目前密碼'),
    newPassword: z
      .string()
      .min(8, '新密碼至少需 8 個字元')
      .regex(/[A-Za-z]/, '需包含英文字母')
      .regex(/\d/, '需包含數字'),
    confirmPassword: z.string().min(1, '請再次輸入新密碼'),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: '兩次輸入的新密碼不一致',
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ['newPassword'],
    message: '新密碼不可與目前密碼相同',
  });

type Values = z.infer<typeof schema>;

export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, initializing, isAuthenticated, changePassword } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const forced = Boolean(user?.mustChangePassword);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  useEffect(() => {
    if (!initializing && !isAuthenticated) router.replace('/login');
  }, [initializing, isAuthenticated, router]);

  async function onSubmit(values: Values) {
    setError(null);
    try {
      await changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      setDone(true);
      setTimeout(() => router.replace('/dashboard'), 800);
    } catch (err) {
      const apiErr = err instanceof ApiRequestError ? err : null;
      setError(apiErr?.message ?? '變更密碼失敗');
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl">變更密碼</CardTitle>
          <CardDescription>
            {forced ? '首次登入或密碼已重設，請先變更密碼後再繼續使用系統。' : '請輸入目前密碼與新密碼。'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {done ? (
            <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              密碼已更新，正在返回…
            </p>
          ) : (
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="currentPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>目前密碼</FormLabel>
                      <FormControl>
                        <Input type="password" autoComplete="current-password" autoFocus {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="newPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>新密碼</FormLabel>
                      <FormControl>
                        <Input type="password" autoComplete="new-password" {...field} />
                      </FormControl>
                      <FormDescription>至少 8 個字元，需包含英文字母與數字。</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="confirmPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>確認新密碼</FormLabel>
                      <FormControl>
                        <Input type="password" autoComplete="new-password" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {error ? (
                  <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
                ) : null}
                <div className="flex gap-2">
                  {!forced ? (
                    <Button type="button" variant="outline" onClick={() => router.back()}>
                      取消
                    </Button>
                  ) : null}
                  <Button type="submit" className="flex-1" disabled={form.formState.isSubmitting}>
                    {form.formState.isSubmitting ? '更新中…' : '變更密碼'}
                  </Button>
                </div>
              </form>
            </Form>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
