import { z } from "zod";

/**
 * @ebook-reader/shared — single source of truth for the convert contract +
 * file validation, imported by both apps/web and apps/api so they can't
 * drift (decisions.md D11).
 */

export const SUPPORTED_FORMATS = ["pdf", "epub"] as const;

export const formatSchema = z.enum(SUPPORTED_FORMATS);
export type Format = z.infer<typeof formatSchema>;

export {
  PDF_MIME_TYPES,
  PDF_EXTENSIONS,
  EPUB_MIME_TYPES,
  EPUB_EXTENSIONS,
  MP3_MIME_TYPES,
  MP3_EXTENSIONS,
  MP4_MIME_TYPES,
  MP4_EXTENSIONS,
  WEBM_MIME_TYPES,
  WEBM_EXTENSIONS,
  pdfMimeSchema,
  epubMimeSchema,
  FILE_TYPES,
  fileTypeSchema,
  MEDIA_KINDS,
  mediaKindSchema,
  kindForFormat,
  DEFAULT_MAX_UPLOAD_MB,
  BYTES_PER_MB,
  DEFAULT_MAX_UPLOAD_BYTES,
  maxUploadBytesFromMb,
  detectFileType,
  isFileSizeValid,
} from "./file-validation.js";
export type { PdfMimeType, EpubMimeType, FileType, MediaKind } from "./file-validation.js";

export {
  libraryBookSchema,
  libraryListSchema,
  progressAnswerSchema,
  updateProgressSchema,
  LIBRARY_SORTS,
  librarySortSchema,
  LIBRARY_GROUPS,
  libraryGroupSchema,
  BOOK_SOURCES,
  bookSourceSchema,
  CONVERT_STATUSES,
  convertStatusSchema,
  convertTargetForFormat,
} from "./library-book.js";
export type {
  LibraryBook,
  UpdateProgressRequest,
  LibrarySort,
  LibraryGroup,
  BookSource,
  ConvertStatus,
} from "./library-book.js";

export {
  LOOKUP_SOURCES,
  lookupSourceSchema,
  LOOKUP_SOURCE_NAMES,
  lookupSourceForKind,
  isLookupCoverRef,
  lookupCandidateSchema,
  lookupSearchParamsSchema,
  LOOKUP_MAX_CANDIDATES,
  lookupSearchResponseSchema,
  LOOKUP_FIELDS,
  lookupFieldValue,
  lookupApplySchema,
} from "./lookup.js";
export type {
  LookupSource,
  LookupCandidate,
  LookupSearchParams,
  LookupSearchResponse,
  LookupField,
  LookupApplyRequest,
} from "./lookup.js";

export {
  CATALOG_SORTS,
  catalogSortSchema,
  catalogSearchParamsSchema,
  catalogBookSchema,
  catalogSearchResponseSchema,
  importRequestSchema,
} from "./catalog.js";
export type { CatalogSort, CatalogSearchParams, CatalogBook, CatalogSearchResponse, ImportRequest } from "./catalog.js";

export {
  PAGE_ASPECT,
  NOTE_TOOLS,
  noteToolSchema,
  NOTE_NIBS,
  NOTE_TOOL_LABELS,
  STROKE_VB,
  HIGHLIGHTER_OPACITY,
  HIGHLIGHTER_SCALE,
  nibNoise,
  nibPasses,
  nibPassPoints,
  hasRealPressure,
  strokeNibPasses,
  PAGE_TEMPLATES,
  pageTemplateSchema,
  PAGE_ORIENTATIONS,
  pageAspect,
  strokePointSchema,
  strokeSchema,
  textBoxSchema,
  notePageSchema,
  noteSchema,
  noteSummarySchema,
  noteListSchema,
  createNoteSchema,
  updateNoteSchema,
  MAX_FOLDER_NAME,
  noteFolderSchema,
  noteFolderListSchema,
  createNoteFolderSchema,
  updateNoteFolderSchema,
  moveNoteSchema,
} from "./notes.js";
export type {
  NoteTool,
  NoteNib,
  NibStrokeOptions,
  NibPass,
  PageTemplate,
  PageOrientation,
  StrokePoint,
  Stroke,
  TextBox,
  NotePage,
  Note,
  NoteSummary,
  CreateNoteRequest,
  UpdateNoteRequest,
  NoteFolder,
  CreateNoteFolderRequest,
  UpdateNoteFolderRequest,
  MoveNoteRequest,
} from "./notes.js";

export {
  PROFILE_COLORS,
  profileColorSchema,
  MAX_PROFILES_PER_ACCOUNT,
  profileSchema,
  profileListSchema,
  createProfileSchema,
  updateProfileSchema,
  fontSettingsSchema,
  preferencesSchema,
} from "./profile.js";
export type {
  ProfileColor,
  Profile,
  CreateProfileRequest,
  UpdateProfileRequest,
  FontSettingsPreference,
  Preferences,
} from "./profile.js";

export {
  DIAGNOSTIC_SEVERITIES,
  diagnosticSeveritySchema,
  DIAGNOSTIC_CODES,
  diagnosticCodeSchema,
  diagnosticSchema,
  COMPILE_STATUSES,
  compileStatusSchema,
  latexProjectSchema,
  latexFileSchema,
  latexCompileResultSchema,
  documentVersionSchema,
} from "./latex.js";
export type {
  DiagnosticSeverity,
  DiagnosticCode,
  Diagnostic,
  CompileStatus,
  LatexProject,
  LatexFile,
  LatexCompileResult,
  DocumentVersion,
} from "./latex.js";

export {
  DISCORD_ID_PATTERN,
  discordIdSchema,
  JUKEBOX_MAX_WAIT_SECONDS,
  PLAYER_ONLINE_WINDOW_MS,
  UPCOMING_LENGTH,
  JUKEBOX_FAILURE_BUDGET,
  MAX_ADDED_BY_NAME,
  trackSchema,
  ADDED_BY_KINDS,
  addedByKindSchema,
  queueEntrySchema,
  voiceChannelSchema,
  PLAYER_STATES,
  playerStateSchema,
  REPEAT_MODES,
  repeatModeSchema,
  playerSchema,
  playerListSchema,
  botCommandSchema,
  botCommandsResponseSchema,
  botCommandsQuerySchema,
  SIMPLE_CONTROL_ACTIONS,
  controlRequestSchema,
  settingsRequestSchema,
  QUEUE_POSITIONS,
  queueAddRequestSchema,
  queueMoveRequestSchema,
  botStatusRequestSchema,
  botStatusResponseSchema,
  ADVANCE_REASONS,
  botAdvanceRequestSchema,
  jukeboxPlaySchema,
  botAdvanceResponseSchema,
  comparePlaylistOrder,
} from "./jukebox.js";
export type {
  Track,
  AddedByKind,
  QueueEntry,
  VoiceChannel,
  PlayerState,
  RepeatMode,
  Player,
  BotCommand,
  BotCommandsResponse,
  ControlRequest,
  SettingsRequest,
  QueueAddRequest,
  QueueMoveRequest,
  BotStatusRequest,
  BotStatusResponse,
  BotAdvanceRequest,
  JukeboxPlay,
  BotAdvanceResponse,
} from "./jukebox.js";
