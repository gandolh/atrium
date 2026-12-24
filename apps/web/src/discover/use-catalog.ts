import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { fetchCatalog, importCatalogBook, type CatalogQuery } from "./discover-api";

export function catalogKey(query: CatalogQuery) {
  return ["catalog", query.q ?? "", query.topic ?? "", query.languages ?? ""] as const;
}

export function useCatalogSearch(query: CatalogQuery) {
  return useInfiniteQuery({
    queryKey: catalogKey(query),
    queryFn: ({ pageParam }) => fetchCatalog(query, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => last.nextPage,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  });
}

export function useImportBook() {
  const qc = useQueryClient();
  return useMutation({
    meta: { handlesError: true },
    mutationFn: (gutenbergId: number) => importCatalogBook(gutenbergId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["library"] });
    },
  });
}
