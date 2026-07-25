'use client';

import { useEffect, useState, type ReactNode } from 'react';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import type { PageMeta } from '@/lib/api/types';
import { cn } from '@/lib/utils';

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  meta?: PageMeta;
  loading?: boolean;
  /** Current 1-based page. */
  page: number;
  onPageChange(page: number): void;
  /** Current search string (controlled by parent). */
  search: string;
  onSearchChange(value: string): void;
  searchPlaceholder?: string;
  /** Hide the search box entirely. */
  enableSearch?: boolean;
  emptyMessage?: string;
  className?: string;
  /** Extra filter controls rendered beside the search box. */
  toolbar?: ReactNode;
  /** Make rows clickable (e.g. navigate to a detail page). */
  onRowClick?(row: TData): void;
}

/**
 * TanStack Table wrapper with server-side pagination + debounced search.
 * The parent owns page/search state and feeds fresh data + meta back in.
 */
export function DataTable<TData, TValue>({
  columns,
  data,
  meta,
  loading = false,
  page,
  onPageChange,
  search,
  onSearchChange,
  searchPlaceholder = '搜尋…',
  enableSearch = true,
  emptyMessage = '沒有資料',
  className,
  toolbar,
  onRowClick,
}: DataTableProps<TData, TValue>) {
  const [searchInput, setSearchInput] = useState(search);

  // Keep local input in sync when parent resets search externally.
  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  // Debounce search → parent (resets to page 1 handled by parent).
  useEffect(() => {
    const handle = setTimeout(() => {
      if (searchInput !== search) onSearchChange(searchInput);
    }, 350);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualFiltering: true,
    pageCount: meta?.totalPages ?? -1,
  });

  const totalPages = meta?.totalPages ?? 1;
  const total = meta?.total ?? data.length;

  return (
    <div className={cn('space-y-4', className)}>
      {enableSearch || toolbar ? (
        <div className="flex flex-wrap items-center gap-2">
          {enableSearch ? (
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={searchPlaceholder}
                className="pl-9"
              />
            </div>
          ) : null}
          {toolbar}
        </div>
      ) : null}

      <div className="rounded-md border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} style={{ width: header.getSize() !== 150 ? header.getSize() : undefined }}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  載入中…
                </TableCell>
              </TableRow>
            ) : table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  className={onRowClick ? 'cursor-pointer' : undefined}
                  onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center text-muted-foreground">
                  {emptyMessage}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          共 {total} 筆，第 {page} / {Math.max(totalPages, 1)} 頁
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={loading || page <= 1}
          >
            <ChevronLeft className="h-4 w-4" />
            上一頁
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={loading || page >= totalPages}
          >
            下一頁
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
