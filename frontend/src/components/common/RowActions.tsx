'use client';

import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/lib/auth/AuthContext';

interface RowActionsProps {
  onEdit?: () => void;
  onDelete?: () => void;
  editPermission?: string;
  deletePermission?: string;
}

/** Standard per-row edit/delete menu, permission-gated. */
export function RowActions({ onEdit, onDelete, editPermission, deletePermission }: RowActionsProps) {
  const { has } = useAuth();
  const canEdit = onEdit && (!editPermission || has(editPermission));
  const canDelete = onDelete && (!deletePermission || has(deletePermission));

  if (!canEdit && !canDelete) return <span className="text-muted-foreground">—</span>;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="操作">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {canEdit ? (
          <DropdownMenuItem onSelect={() => onEdit?.()}>
            <Pencil className="h-4 w-4" />
            編輯
          </DropdownMenuItem>
        ) : null}
        {canEdit && canDelete ? <DropdownMenuSeparator /> : null}
        {canDelete ? (
          <DropdownMenuItem
            onSelect={() => onDelete?.()}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
            刪除
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
