'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  DealStatus,
  OwnerDateRange,
  OwnerDealDetailResponse,
  OwnerDealListResponse,
  OwnerSettlementsResponse,
  OwnerSummaryResponse,
} from '@valueskins/shared';
import { api } from '@/lib/api/client';

export const ownerKeys = {
  all: ['owner'] as const,
  summaries: ['owner', 'summary'] as const,
  summary: (range: OwnerDateRange | null) =>
    ['owner', 'summary', range?.from ?? null, range?.to ?? null] as const,
  deals: ['owner', 'deals'] as const,
  dealList: (filter: OwnerDealFilter, cursor: string | null) =>
    [
      'owner',
      'deals',
      filter.range?.from ?? null,
      filter.range?.to ?? null,
      filter.status,
      filter.q,
      filter.showHidden,
      cursor,
    ] as const,
  deal: (id: string) => ['owner', 'deal', id] as const,
  settlements: ['owner', 'settlements'] as const,
};

/** GET /api/owner/settlements: the latest Razorpay settlements, or null when not loaded. */
export function useOwnerSettlements() {
  return useQuery({
    queryKey: ownerKeys.settlements,
    queryFn: () => api<OwnerSettlementsResponse>('GET', '/owner/settlements'),
  });
}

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

/** The deal table filters, as the page URL holds them (SPEC 12a). */
export interface OwnerDealFilter {
  range: OwnerDateRange | null;
  status: DealStatus | '';
  q: string;
  showHidden: boolean;
}

/** GET /api/owner/deals, 25 a page; the previous page stays on screen while the next loads. */
export function useOwnerDeals(filter: OwnerDealFilter, cursor: string | null) {
  return useQuery({
    queryKey: ownerKeys.dealList(filter, cursor),
    queryFn: () => {
      const search = new URLSearchParams();
      if (filter.range) {
        search.set('from', filter.range.from);
        search.set('to', filter.range.to);
      }
      if (filter.status) search.set('status', filter.status);
      if (filter.q) search.set('q', filter.q);
      if (filter.showHidden) search.set('showHidden', 'true');
      if (cursor) search.set('cursor', cursor);
      const qs = search.toString();
      return api<OwnerDealListResponse>('GET', `/owner/deals${qs ? `?${qs}` : ''}`);
    },
    placeholderData: keepPreviousData,
  });
}

/** GET /api/owner/deals/:id. */
export function useOwnerDeal(id: string) {
  return useQuery({
    queryKey: ownerKeys.deal(id),
    queryFn: () => api<OwnerDealDetailResponse>('GET', `/owner/deals/${encodeURIComponent(id)}`),
  });
}
