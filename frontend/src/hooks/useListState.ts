'use client';

import { useMemo, useState } from 'react';

import type { ListParams } from '@/lib/api/types';

/** Manage page + search state for a server-paged list. */
export function useListState(pageSize = 20) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  const params: ListParams = useMemo(
    () => ({ page, pageSize, search: search || undefined }),
    [page, pageSize, search],
  );

  return {
    page,
    setPage,
    search,
    /** Setting search resets to page 1. */
    setSearch: (value: string) => {
      setSearch(value);
      setPage(1);
    },
    params,
  };
}
