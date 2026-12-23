import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { fetchCatalog, importCatalogBook, type CatalogQuery } from "./discover-api";

export function catalogKey(query: CatalogQuery) {
  return ["catalog", query.q ?? "", query.topic ?? "", query.languages ?? "", query.page ?? 1] as const;
}

export function useCatalogSearch(query: CatalogQuery) {
  return useQuery({
    queryKey: catalogKey(query),
    queryFn: () => fetchCatalog(query),
    placeholderData: keepPreviousData,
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
