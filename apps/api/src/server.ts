import closeWithGrace from "close-with-grace";
import { buildApp } from "./app.js";
import {
  CONNECTION_TIMEOUT_MS,
  DATA_DIR,
  DOCUMENT_VERSIONS_DIR,
  ENV_FILE,
  ENV_FILE_LOADED,
  HOST,
  INBOX_DIR,
  KEEP_ALIVE_TIMEOUT_MS,
  LATEX_PROJECTS_DIR,
  LIBRARY_FILES_DIR,
  MAX_UPLOAD_MB,
  PORT,
  REQUEST_TIMEOUT_MS,
  SHUTDOWN_DELAY_MS,
  THUMBNAILS_DIR,
  TRUSTED_PROXIES,
  WARN_WITHOUT_TRUSTED_PROXIES,
} from "./config.js";
import { initDatabase, logMigratedAccounts } from "./db/bootstrap.js";
import { closeDatabase } from "./db/knex.js";
import {
  backfillLibraryMetadata,
  cancelAllConverts,
  isCalibreAvailable,
  startInboxScan,
  stopInboxScan,
  sweepInterruptedOutputs,
  sweepOrphanThumbnails,
} from "./features/library/index.js";
import { sweepAbandonedFetches } from "./features/music-fetch/index.js";
import { cancelAllLatexCompiles } from "./features/latex/index.js";
import { startCatalogRefresh, stopCatalogRefresh } from "./features/catalog/index.js";
import { createWardClient, wardClientOptionsFromEnv } from "../vendor/ward/ward-auth.js";

const { accounts, migratedAccounts, freedMigrationLock } = await initDatabase().catch((err: unknown) => {
  console.error("database bootstrap failed:", err);
  process.exit(1);
});
const wardOptions = wardClientOptionsFromEnv();
const wardClient = wardOptions === undefined ? undefined : await createWardClient(wardOptions);
const app = await buildApp({
  accounts,
  wardClient,
  server: {
    logger: true,
    trustProxy: ["loopback", ...TRUSTED_PROXIES],
    connectionTimeout: CONNECTION_TIMEOUT_MS,
    requestTimeout: REQUEST_TIMEOUT_MS,
    keepAliveTimeout: KEEP_ALIVE_TIMEOUT_MS,
  },
});

async function checkCalibre(): Promise<void> {
  if (await isCalibreAvailable()) {
    app.log.info("Calibre `ebook-convert` found on PATH — conversion enabled.");
    return;
  }
  app.log.warn(
    "============================================================\n" +
      "  WARNING: `ebook-convert` (Calibre) was NOT found on PATH.\n" +
      "  Book conversion (PDF <-> EPUB) will fail on every attempt.\n" +
      "  Install Calibre and ensure `ebook-convert` is on PATH.\n" +
      "  See decisions.md D5.\n" +
      "============================================================",
  );
}

function checkTrustedProxies(): void {
  if (!WARN_WITHOUT_TRUSTED_PROXIES || TRUSTED_PROXIES.length > 0) return;
  app.log.warn(
    "============================================================\n" +
      "  WARNING: AUTH_TRUSTED_PROXIES is not set.\n" +
      "  Behind a container proxy every client then shares one\n" +
      "  sign-in lockout counter: six wrong passwords from anyone\n" +
      "  lock every account out of password sign-in for 15 minutes.\n" +
      "  Set it to the proxy's network, e.g. 172.16.0.0/12 for\n" +
      "  Docker's default bridges. See .env.example.\n" +
      "============================================================",
  );
}

async function sweepOutputs(): Promise<void> {
  try {
    const removed = await sweepInterruptedOutputs();
    if (removed > 0) app.log.info({ removed }, "removed interrupted conversion output");
  } catch (err) {
    app.log.error({ err }, "conversion output sweep failed");
  }
}

async function sweepFetchFolders(): Promise<void> {
  try {
    const removed = await sweepAbandonedFetches();
    if (removed > 0) app.log.info({ removed }, "removed the folders of killed music fetches");
  } catch (err) {
    app.log.error({ err }, "music fetch folder sweep failed");
  }
}

async function start(): Promise<void> {
  try {
    await checkCalibre();
    checkTrustedProxies();
    if (freedMigrationLock) {
      app.log.warn("freed the migration lock that an earlier process left: it was killed during a start");
    }
    logMigratedAccounts(app.log, migratedAccounts, { signInWithWard: wardClient !== undefined });
    await sweepOutputs();
    await sweepFetchFolders();
    await app.listen({ port: PORT, host: HOST });
    app.log.info(
      {
        maxUploadMb: MAX_UPLOAD_MB,
        storageRoots: {
          data: DATA_DIR,
          library: LIBRARY_FILES_DIR,
          thumbnails: THUMBNAILS_DIR,
          latex: LATEX_PROJECTS_DIR,
          versions: DOCUMENT_VERSIONS_DIR,
          inbox: INBOX_DIR,
        },
        envFile: { path: ENV_FILE, loaded: ENV_FILE_LOADED },
        signInWithWard: wardClient === undefined ? "off" : wardClient.issuer,
      },
      "API ready",
    );
    void backfillLibraryMetadata(app.log).catch((err) => {
      app.log.error({ err }, "library metadata backfill failed");
    });
    const thumbnailSweep = sweepOrphanThumbnails(app.log).catch((err) => {
      app.log.error({ err }, "orphan thumbnail sweep failed");
    });
    startCatalogRefresh(app.log);
    void thumbnailSweep.then(() => startInboxScan(app.log));
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

closeWithGrace({ delay: SHUTDOWN_DELAY_MS, logger: app.log }, async ({ signal, err }) => {
  if (err) app.log.error({ err }, "closing on an uncaught error");
  const cancelled = await cancelAllConverts();
  if (cancelled > 0) app.log.info({ signal, cancelled }, "cancelled conversions on shutdown");
  const compiles = cancelAllLatexCompiles();
  if (compiles > 0) app.log.info({ signal, compiles }, "cancelled LaTeX compiles on shutdown");
  await stopCatalogRefresh();
  await stopInboxScan();
  await app.close();
  await closeDatabase();
});

void start();
