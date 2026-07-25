'use client';

import type { ReactNode } from 'react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface FormDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  description?: string;
  /** HTML form id that the footer submit button targets. */
  formId: string;
  submitLabel?: string;
  cancelLabel?: string;
  submitting?: boolean;
  /** `destructive` styles the submit button red (high-risk actions). */
  submitVariant?: 'default' | 'destructive';
  className?: string;
  children: ReactNode;
}

/**
 * Modal wrapper around a form. The submit button lives in the footer and is
 * wired to the inner `<form id={formId}>` via the `form` attribute, so both
 * Enter-to-submit and the button trigger the same submit handler.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  formId,
  submitLabel = '儲存',
  cancelLabel = '取消',
  submitting = false,
  submitVariant = 'default',
  className,
  children,
}: FormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => (!submitting ? onOpenChange(next) : undefined)}>
      <DialogContent className={className}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto px-1">{children}</div>
        <DialogFooter>
          <Button variant="outline" type="button" onClick={() => onOpenChange(false)} disabled={submitting}>
            {cancelLabel}
          </Button>
          <Button type="submit" form={formId} variant={submitVariant} disabled={submitting}>
            {submitting ? '處理中…' : submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
