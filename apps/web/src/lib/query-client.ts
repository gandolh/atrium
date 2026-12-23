import { MutationCache, QueryClient } from "@tanstack/react-query";

import { dismiss, notify } from "../components/ui/Toast";
import { ApiError, serverSentence } from "./api-client";

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: {
      /** The place that makes the change says itself when it fails. */
      handlesError?: boolean;
    };
  }
}

let shown: string | null = null;

function takeBack(): void {
  if (shown) dismiss(shown);
  shown = null;
}

export function sayItFailed(error: unknown): void {
  takeBack();
  shown = notify({ title: serverSentence(error) ?? "Couldn't save. Try again.", type: "error" });
}

function isKept(mutationId: number): boolean {
  return mutationCache.getAll().some((kept) => kept.mutationId === mutationId);
}

const mutationCache = new MutationCache({
  onError: (error, _variables, _onMutateResult, mutation) => {
    // Gone from the cache: the session ended or another profile took over while it was on its way, and the screen shows
    // that already.
    if (mutation.meta?.handlesError || !isKept(mutation.mutationId)) return;
    sayItFailed(error);
  },
  onSuccess: (_data, _variables, _onMutateResult, mutation) => {
    if (!mutation.meta?.handlesError) takeBack();
  },
});

export const queryClient = new QueryClient({
  mutationCache,
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status === 401) return false;
        return failureCount < 2;
      },
    },
    // Without a network a change fails at once and says so. It would wait otherwise, and be made much later unasked.
    mutations: { networkMode: "always" },
  },
});
