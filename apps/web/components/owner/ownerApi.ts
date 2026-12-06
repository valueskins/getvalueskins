'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  DealStatus,
  OwnerBrandListResponse,
  OwnerCreatorListResponse,
  OwnerDateRange,
  OwnerDealDetailResponse,
  OwnerDealListResponse,
  OwnerFunnelResponse,
  OwnerHealthResponse,
  OwnerInProgressResponse,
  OwnerLeaderboardsResponse,
  OwnerSettlementsResponse,
  OwnerSummaryResponse,
  OwnerUsersSummaryResponse,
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
  /** Money in progress, platform health, the funnel and leaderboards: one call reloads them all. */
  progress: ['owner', 'progress'] as const,
  inProgress: ['owner', 'progress', 'in-progress'] as const,
  health: (range: OwnerDateRange | null) =>
    ['owner', 'progress', 'health', range?.from ?? null, range?.to ?? null] as const,
  funnel: (range: OwnerDateRange | null) =>
    ['owner', 'progress', 'funnel', range?.from ?? null, range?.to ?? null] as const,
  leaderboards: (range: OwnerDateRange | null) =>
    ['owner', 'progress', 'leaderboards', range?.from ?? null, range?.to ?? null] as const,
  /** Everything of the creators and brands section, so one call reloads all of it. */
  people: ['owner', 'people'] as const,
  peopleSummary: (range: OwnerDateRange | null) =>
    ['owner', 'people', 'summary', range?.from ?? null, range?.to ?? null] as const,
  creatorList: (filter: OwnerCreatorFilter, cursor: string | null) =>
    [
      'owner',
      'people',
      'creators',
      filter.range?.from ?? null,
      filter.range?.to ?? null,
      filter.q,
      filter.city,
      filter.onboarded,
      cursor,
    ] as const,
  brandList: (filter: OwnerBrandFilter, cursor: string | null) =>
    [
      'owner',
      'people',
      'brands',
      filter.range?.from ?? null,
      filter.range?.to ?? null,
      filter.q,
      cursor,
    ] as const,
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

function rangeSearch(range: OwnerDateRange | null): URLSearchParams {
  const search = new URLSearchParams();
  if (range) {
    search.set('from', range.from);
    search.set('to', range.to);
  }
  return search;
}

function withQuery(path: string, search: URLSearchParams): string {
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

/** GET /api/owner/users/summary: creators and brands by the date they signed up. */
export function useOwnerUsersSummary(range: OwnerDateRange | null) {
  return useQuery({
    queryKey: ownerKeys.peopleSummary(range),
    queryFn: () =>
      api<OwnerUsersSummaryResponse>('GET', withQuery('/owner/users/summary', rangeSearch(range))),
  });
}

/** The creators list filters, as the page URL holds them (SPEC 12a). */
export interface OwnerCreatorFilter {
  range: OwnerDateRange | null;
  q: string;
  city: string;
  onboarded: 'true' | 'false' | '';
}

/** GET /api/owner/creators, 25 a page; the previous page stays on screen while the next loads. */
export function useOwnerCreators(filter: OwnerCreatorFilter, cursor: string | null) {
  return useQuery({
    queryKey: ownerKeys.creatorList(filter, cursor),
    queryFn: () => {
      const search = rangeSearch(filter.range);
      if (filter.q) search.set('q', filter.q);
      if (filter.city) search.set('city', filter.city);
      if (filter.onboarded) search.set('onboarded', filter.onboarded);
      if (cursor) search.set('cursor', cursor);
      return api<OwnerCreatorListResponse>('GET', withQuery('/owner/creators', search));
    },
    placeholderData: keepPreviousData,
  });
}

/** The brands list filters, as the page URL holds them (SPEC 12a). */
export interface OwnerBrandFilter {
  range: OwnerDateRange | null;
  q: string;
}

/** GET /api/owner/brands, 25 a page. */
export function useOwnerBrands(filter: OwnerBrandFilter, cursor: string | null) {
  return useQuery({
    queryKey: ownerKeys.brandList(filter, cursor),
    queryFn: () => {
      const search = rangeSearch(filter.range);
      if (filter.q) search.set('q', filter.q);
      if (cursor) search.set('cursor', cursor);
      return api<OwnerBrandListResponse>('GET', withQuery('/owner/brands', search));
    },
    placeholderData: keepPreviousData,
  });
}

/** GET /api/owner/in-progress: what creators are still owed, by stage, right now. */
export function useOwnerInProgress() {
  return useQuery({
    queryKey: ownerKeys.inProgress,
    queryFn: () => api<OwnerInProgressResponse>('GET', '/owner/in-progress'),
  });
}

/** GET /api/owner/health: what went wrong in the range (open disputes are always right now). */
export function useOwnerHealth(range: OwnerDateRange | null) {
  return useQuery({
    queryKey: ownerKeys.health(range),
    queryFn: () => api<OwnerHealthResponse>('GET', withQuery('/owner/health', rangeSearch(range))),
  });
}

/** GET /api/owner/funnel: how far the deals created in the range got. */
export function useOwnerFunnel(range: OwnerDateRange | null) {
  return useQuery({
    queryKey: ownerKeys.funnel(range),
    queryFn: () => api<OwnerFunnelResponse>('GET', withQuery('/owner/funnel', rangeSearch(range))),
  });
}

/** GET /api/owner/leaderboards: the top brands, creators and cities by fee paid date. */
export function useOwnerLeaderboards(range: OwnerDateRange | null) {
  return useQuery({
    queryKey: ownerKeys.leaderboards(range),
    queryFn: () =>
      api<OwnerLeaderboardsResponse>('GET', withQuery('/owner/leaderboards', rangeSearch(range))),
  });
}
