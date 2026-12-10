'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import type {
  DealStatus,
  OwnerAttentionResponse,
  OwnerBrandListResponse,
  OwnerBrandSort,
  OwnerCreatorListResponse,
  OwnerCreatorSort,
  OwnerDateRange,
  OwnerDealDetailResponse,
  OwnerDealListResponse,
  OwnerFunnelResponse,
  OwnerHealthResponse,
  OwnerInProgressResponse,
  OwnerKindFilter,
  OwnerSettlementsResponse,
  OwnerSummaryResponse,
  OwnerUsersSummaryResponse,
} from '@valueskins/shared';
import { api } from '@/lib/api/client';
import { readOwnerKind } from './ownerRange';

/** The deal type in the page URL, which every tab shares (SPEC 12a). */
export function useOwnerKind(): OwnerKindFilter {
  return readOwnerKind(useSearchParams());
}

export const ownerKeys = {
  all: ['owner'] as const,
  summaries: ['owner', 'summary'] as const,
  summary: (range: OwnerDateRange | null, kind: OwnerKindFilter) =>
    ['owner', 'summary', range?.from ?? null, range?.to ?? null, kind] as const,
  deals: ['owner', 'deals'] as const,
  dealList: (filter: OwnerDealFilter, cursor: string | null) =>
    [
      'owner',
      'deals',
      filter.range?.from ?? null,
      filter.range?.to ?? null,
      filter.kind,
      filter.status,
      filter.q,
      filter.showHidden,
      filter.creatorId ?? null,
      filter.brandId ?? null,
      cursor,
    ] as const,
  deal: (id: string) => ['owner', 'deal', id] as const,
  settlements: ['owner', 'settlements'] as const,
  /** Money in progress, platform health, and the funnel: one call reloads them all. */
  progress: ['owner', 'progress'] as const,
  inProgress: (kind: OwnerKindFilter) => ['owner', 'progress', 'in-progress', kind] as const,
  /** What needs the owner now: reloaded with the rest of the progress group. */
  attention: (kind: OwnerKindFilter) => ['owner', 'progress', 'attention', kind] as const,
  health: (range: OwnerDateRange | null, kind: OwnerKindFilter) =>
    ['owner', 'progress', 'health', range?.from ?? null, range?.to ?? null, kind] as const,
  funnel: (range: OwnerDateRange | null, kind: OwnerKindFilter) =>
    ['owner', 'progress', 'funnel', range?.from ?? null, range?.to ?? null, kind] as const,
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
      filter.kind,
      filter.q,
      filter.city,
      filter.onboarded,
      filter.sort,
      cursor,
    ] as const,
  brandList: (filter: OwnerBrandFilter, cursor: string | null) =>
    [
      'owner',
      'people',
      'brands',
      filter.range?.from ?? null,
      filter.range?.to ?? null,
      filter.kind,
      filter.q,
      filter.sort,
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
  const kind = useOwnerKind();
  return useQuery({
    queryKey: ownerKeys.summary(range, kind),
    queryFn: () =>
      api<OwnerSummaryResponse>('GET', withQuery('/owner/summary', rangeSearch(range, kind))),
  });
}

/** The deal table filters, as the page URL holds them (SPEC 12a). */
export interface OwnerDealFilter {
  range: OwnerDateRange | null;
  /** The deal type, from the page URL. */
  kind: OwnerKindFilter;
  status: DealStatus | '';
  q: string;
  showHidden: boolean;
  /** One creator's or one brand's deals, for the people drawers. */
  creatorId?: string;
  brandId?: string;
}

/** GET /api/owner/deals, 25 a page; the previous page stays on screen while the next loads. */
export function useOwnerDeals(filter: OwnerDealFilter, cursor: string | null) {
  return useQuery({
    queryKey: ownerKeys.dealList(filter, cursor),
    queryFn: () => {
      const search = rangeSearch(filter.range, filter.kind);
      if (filter.status) search.set('status', filter.status);
      if (filter.q) search.set('q', filter.q);
      if (filter.showHidden) search.set('showHidden', 'true');
      if (filter.creatorId) search.set('creatorId', filter.creatorId);
      if (filter.brandId) search.set('brandId', filter.brandId);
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

/** The range and, unless it is All, the deal type: what every owner query that follows them sends. */
export function rangeSearch(
  range: OwnerDateRange | null,
  kind: OwnerKindFilter = 'ALL',
): URLSearchParams {
  const search = new URLSearchParams();
  if (range) {
    search.set('from', range.from);
    search.set('to', range.to);
  }
  if (kind !== 'ALL') search.set('kind', kind);
  return search;
}

function withQuery(path: string, search: URLSearchParams): string {
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

/** GET /api/owner/users/summary: creators and brands by the date they signed up. */
export function useOwnerUsersSummary(range: OwnerDateRange | null, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ownerKeys.peopleSummary(range),
    queryFn: () =>
      api<OwnerUsersSummaryResponse>('GET', withQuery('/owner/users/summary', rangeSearch(range))),
  });
}

/** The creators list filters, as the page URL holds them (SPEC 12a). */
export interface OwnerCreatorFilter {
  range: OwnerDateRange | null;
  kind: OwnerKindFilter;
  q: string;
  city: string;
  onboarded: 'true' | 'false' | '';
  /** `newest` is the default order; the others rank every creator that matches. */
  sort: OwnerCreatorSort;
}

/** GET /api/owner/creators, 25 a page; the previous page stays on screen while the next loads. */
export function useOwnerCreators(filter: OwnerCreatorFilter, cursor: string | null) {
  return useQuery({
    queryKey: ownerKeys.creatorList(filter, cursor),
    queryFn: () => {
      const search = rangeSearch(filter.range, filter.kind);
      if (filter.q) search.set('q', filter.q);
      if (filter.city) search.set('city', filter.city);
      if (filter.onboarded) search.set('onboarded', filter.onboarded);
      if (filter.sort !== 'newest') search.set('sort', filter.sort);
      if (cursor) search.set('cursor', cursor);
      return api<OwnerCreatorListResponse>('GET', withQuery('/owner/creators', search));
    },
    placeholderData: keepPreviousData,
  });
}

/** The brands list filters, as the page URL holds them (SPEC 12a). */
export interface OwnerBrandFilter {
  range: OwnerDateRange | null;
  kind: OwnerKindFilter;
  q: string;
  sort: OwnerBrandSort;
}

/** GET /api/owner/brands, 25 a page. */
export function useOwnerBrands(filter: OwnerBrandFilter, cursor: string | null) {
  return useQuery({
    queryKey: ownerKeys.brandList(filter, cursor),
    queryFn: () => {
      const search = rangeSearch(filter.range, filter.kind);
      if (filter.q) search.set('q', filter.q);
      if (filter.sort !== 'newest') search.set('sort', filter.sort);
      if (cursor) search.set('cursor', cursor);
      return api<OwnerBrandListResponse>('GET', withQuery('/owner/brands', search));
    },
    placeholderData: keepPreviousData,
  });
}

/** GET /api/owner/in-progress: what creators are still owed, by stage, right now. */
export function useOwnerInProgress() {
  const kind = useOwnerKind();
  return useQuery({
    queryKey: ownerKeys.inProgress(kind),
    queryFn: () =>
      api<OwnerInProgressResponse>('GET', withQuery('/owner/in-progress', rangeSearch(null, kind))),
  });
}

/** GET /api/owner/attention: what needs the owner right now (the date range does not apply). */
export function useOwnerAttention() {
  const kind = useOwnerKind();
  return useQuery({
    queryKey: ownerKeys.attention(kind),
    queryFn: () =>
      api<OwnerAttentionResponse>('GET', withQuery('/owner/attention', rangeSearch(null, kind))),
  });
}

/** GET /api/owner/health: what went wrong in the range (open disputes are always right now). */
export function useOwnerHealth(range: OwnerDateRange | null) {
  const kind = useOwnerKind();
  return useQuery({
    queryKey: ownerKeys.health(range, kind),
    queryFn: () =>
      api<OwnerHealthResponse>('GET', withQuery('/owner/health', rangeSearch(range, kind))),
  });
}

/** GET /api/owner/funnel: how far the deals created in the range got. */
export function useOwnerFunnel(range: OwnerDateRange | null, enabled = true) {
  const kind = useOwnerKind();
  return useQuery({
    enabled,
    queryKey: ownerKeys.funnel(range, kind),
    queryFn: () =>
      api<OwnerFunnelResponse>('GET', withQuery('/owner/funnel', rangeSearch(range, kind))),
  });
}
