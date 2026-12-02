import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, errorMessage } from '~/services/api/client';

declare module '@tanstack/react-query' {
  interface Register {
    /** silent: no toast (the UI shows the error inline); silentCodes: no toast for these codes. */
    mutationMeta: { silent?: boolean; silentCodes?: string[] };
  }
}

export function makeQueryClient({ onUnauthorized }: { onUnauthorized?: () => void } = {}) {
  const is401 = (e: unknown) => e instanceof ApiError && e.status === 401;
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (e) => {
        if (is401(e)) onUnauthorized?.();
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _v, _c, mutation) => {
        if (is401(error)) return onUnauthorized?.();
        if (mutation.meta?.silent) return;
        if (error instanceof ApiError && error.code && mutation.meta?.silentCodes?.includes(error.code)) return;
        toast.error(errorMessage(error));
      },
    }),
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: false,
        retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2,
      },
      mutations: { retry: false },
    },
  });
}
