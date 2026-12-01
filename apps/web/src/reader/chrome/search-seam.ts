export interface SearchMatch {
  excerpt: string;
  target: unknown;
  label?: string;
}

export interface SearchProvider {
  search(query: string): Promise<SearchMatch[]>;
}
