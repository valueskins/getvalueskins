'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type {
  OwnerDateRange,
  OwnerHiddenDealsResponse,
  OwnerSummaryResponse,
} from '@valueskins/shared';
import { api } from '@/lib/api/client';

export const ownerKeys = {
  all: ['owner'] as const,
  summaries: ['owner', 'summary'] as const,
  summary: (range: OwnerDateRange | null) =>
    ['owner', 'summary', range?.from ?? null, range?.to ?? null] as const,
  hidden: ['owner', 'hidden-deals'] as const,
};

/** GET /api/owner/summary for a range, or for all time. */
export function useOwnerSummary(range: OwnerDateRange | null) {
  return useQuery({
    queryKey: ownerKeys.summary(range),
    queryFn: () => {
      const query = range
        ? `?${new URLSearchParams({ from: range.from, to: range.to }).toString()}`
        : '';
      return api<OwnerSummaryResponse>('GET', `/owner/summary${query}`);
    },
  });
}

/** GET /api/owner/hidden-deals, 50 a page. */
export function useOwnerHiddenDeals() {
  return useInfiniteQuery({
    queryKey: ownerKeys.hidden,
    queryFn: ({ pageParam }) => {
      const search = new URLSearchParams({ limit: '50' });
      if (pageParam) search.set('cursor', pageParam);
      return api<OwnerHiddenDealsResponse>('GET', `/owner/hidden-deals?${search.toString()}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}
