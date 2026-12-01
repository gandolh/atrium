export const CATALOG_TOPICS = [
  "Fiction",
  "Science fiction",
  "Mystery",
  "Philosophy",
  "History",
  "Poetry",
  "Children",
] as const;

export const CATALOG_LANGUAGES: { value: string; label: string }[] = [
  { value: "en", label: "English" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "es", label: "Spanish" },
  { value: "it", label: "Italian" },
  { value: "pt", label: "Portuguese" },
  { value: "nl", label: "Dutch" },
  { value: "ru", label: "Russian" },
];

export const DEFAULT_CATALOG_LANGUAGE = "en";
