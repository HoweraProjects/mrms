'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

import { subscribeFeedback, type FeedbackMessage } from '@/lib/feedback';
import { cn } from '@/lib/utils';

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
} as const;

/**
 * Renders the feedback toast stack (bottom-right). Mounted once in Providers.
 */
export function Toaster() {
  const [messages, setMessages] = useState<FeedbackMessage[]>([]);

  useEffect(() => {
    const timers = new Map<number, ReturnType<typeof setTimeout>>();
    const unsubscribe = subscribeFeedback((message) => {
      setMessages((prev) => [...prev.slice(-4), message]);
      timers.set(
        message.id,
        setTimeout(() => {
          setMessages((prev) => prev.filter((m) => m.id !== message.id));
          timers.delete(message.id);
        }, message.duration),
      );
    });
    return () => {
      unsubscribe();
      timers.forEach((t) => clearTimeout(t));
    };
  }, []);

  if (messages.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-2"
      role="status"
      aria-live="polite"
    >
      {messages.map((message) => {
        const Icon = ICONS[message.kind];
        return (
          <div
            key={message.id}
            className={cn(
              'pointer-events-auto flex items-start gap-2 rounded-md border bg-background p-3 text-sm shadow-lg',
              message.kind === 'success' && 'border-emerald-300 text-emerald-800',
              message.kind === 'error' && 'border-destructive/50 text-destructive',
              message.kind === 'info' && 'border-sky-300 text-sky-800',
            )}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="flex-1 whitespace-pre-line break-words">{message.text}</p>
            <button
              type="button"
              aria-label="關閉"
              className="shrink-0 rounded-sm opacity-60 hover:opacity-100"
              onClick={() => setMessages((prev) => prev.filter((m) => m.id !== message.id))}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
