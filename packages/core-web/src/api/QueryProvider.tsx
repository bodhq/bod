import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

import { useAuthStore } from "../auth/store";
import { isUnauthenticated } from "./api-errors";

// presmerovani resi AuthProvider, verejne formulare zustavaji na sve adrese
const handleAuthError = (error: unknown, queryClient: QueryClient) => {
  if (isUnauthenticated(error)) {
    queryClient.clear();
    useAuthStore.getState().setSessionUser(null);
  }
};

function makeQueryClient() {
  const mutationVersions = new WeakMap<object, number>();
  const queryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        // Vymazání aktivního veřejného dotazu by při 401 spustilo další načtení.
        if (query.meta?.publicEndpoint !== true) handleAuthError(error, queryClient);
      },
    }),
    mutationCache: new MutationCache({
      onMutate: (_variables, mutation) => {
        mutationVersions.set(mutation, useAuthStore.getState().sessionVersion);
      },
      onError: (error, _variables, _context, mutation) => {
        if (mutationVersions.get(mutation) === useAuthStore.getState().sessionVersion) {
          handleAuthError(error, queryClient);
        }
      },
      onSettled: (_data, _error, _variables, _context, mutation) => {
        mutationVersions.delete(mutation);
      },
    }),
    defaultOptions: {
      queries: {
        retry: (failures, error) => {
          const status = (error as { status?: number }).status;
          return (
            !isUnauthenticated(error) && !(status && status >= 400 && status < 500) && failures < 2
          );
        },
        // Zamezí zbytečnému refetchi při každém překliknutí okna
        refetchOnWindowFocus: false,
        staleTime: 60 * 1000,
      },
    },
  });
  return queryClient;
}

export function QueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
