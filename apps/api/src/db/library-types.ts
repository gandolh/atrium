import type { BookSource, ConvertStatus, FileType, MediaKind } from "@ebook-reader/shared";

export interface BookConvertFields {
  converted_from: string | null;
  convert_status: ConvertStatus;
  convert_error: string | null;
  convert_started_at: string | null;
  converted_to: string | null;
}

export interface BookRow extends BookConvertFields {
  id: string;
  title: string;
  author: string | null;
  format: FileType;
  size_bytes: number;
  progress: number;
  created_at: string;
  last_opened_at: string | null;
  series: string | null;
  series_index: number | null;
  subjects: string | null;
  source: BookSource;
  source_id: string | null;
  kind: MediaKind;
  duration_seconds: number | null;
}

export type NewBookRow = Omit<BookRow, keyof BookConvertFields>;
