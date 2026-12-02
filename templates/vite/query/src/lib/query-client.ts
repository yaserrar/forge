import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { qk } from '~/lib/query-keys';
import { ApiError, errorMessage } from '~/services/api/client';

declare module '@tanstack/react-query' {
  interface Register {
    /** silent: the mutation shows its own error (inline form message) instead of the default toast. */
    mutationMeta: { silent?: boolean };
  }
}

export type MutationOptions = { silent?: boolean };
const isUnauthorized = (e: unknown) => e instanceof ApiError && e.status === 401;

/** `onUnauthorized` runs when any request (other than the session check) answers 401: back to sign-in. */
export const createQueryClient = ({ onUnauthorized }: { onUnauthorized?: () => void } = {}) =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        if (isUnauthorized(error) && query.queryKey[0] !== qk.session[0]) onUnauthorized?.();
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        if (isUnauthorized(error)) return onUnauthorized?.();
        if (!mutation.meta?.silent) toast.error(errorMessage(error));
      },
    }),
    defaultOptions: {
      queries: {
        // A 4xx will not fix itself: fail fast. Network errors and 5xx get two retries.
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
        staleTime: 30_000,
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
  });
