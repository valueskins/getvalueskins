'use client';

import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api/client';

export const ownerSessionKey = ['owner', 'me'] as const;

/**
 * Whether this browser holds a live owner session (SPEC 12a): true for 200, false for 401. Any other
 * failure is an error, so the page can say so instead of sending the owner to log in again.
 */
export function useOwnerSession() {
  return useQuery({
    queryKey: ownerSessionKey,
    queryFn: async (): Promise<boolean> => {
      try {
        await api('GET', '/owner/me');
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return false;
        throw err;
      }
    },
    staleTime: 0,
  });
}
