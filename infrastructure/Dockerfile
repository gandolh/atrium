# syntax=docker/dockerfile:1.20.0

FROM node:26.15.0-bookworm-slim AS deps
# better-sqlite3 and sharp are native. Both ship prebuilds for linux-x64, so
# this is the fallback path rather than the normal one.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY --parents apps/*/package.json ./
COPY --parents packages/*/package.json ./
COPY vendor/domutils-compat ./vendor/domutils-compat
RUN npm ci -w @ebook-reader/api -w @ebook-reader/shared -w @ebook-reader/typeset --include-workspace-root

FROM deps AS builder
COPY packages ./packages
COPY apps ./apps
# Workspace packages BEFORE the app that imports them, and both of them: the
# API imports @ebook-reader/shared AND @ebook-reader/typeset, and tsc needs the
# emitted .d.ts of each. Building only `shared` fails with four errors that read
# like unrelated type problems ("'aborted' does not exist in type WorkerSignal")
# rather than "you forgot to build typeset", which is what makes this worth
# spelling out instead of leaning on `--workspaces`: that runs in declaration
# order, not dependency order.
RUN npm run build -w @ebook-reader/shared \
 && npm run build -w @ebook-reader/typeset \
 && npm run build -w @ebook-reader/api

FROM node:26.15.0-bookworm-slim AS proddeps
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY --parents apps/*/package.json ./
COPY --parents packages/*/package.json ./
COPY vendor/domutils-compat ./vendor/domutils-compat
RUN npm ci --omit=dev \
      --workspace @ebook-reader/api \
      --workspace @ebook-reader/shared \
      --workspace @ebook-reader/typeset
# Keep every linux prebuild; delete only what this image can never be. (A
# whitelist here deletes everything — see Ward's Dockerfile for the incident.)
RUN cd node_modules \
 && find . -name '*.o' -delete \
 && find . -type d -name obj.target -prune -exec rm -rf {} + \
 && rm -rf better-sqlite3/deps better-sqlite3/src \
 && find . -type d -name prebuilds -exec sh -c \
      'rm -f "$1"/darwin-*.node "$1"/win32-*.node "$1"/android-*.node' _ {} \;

FROM node:26.15.0-bookworm-slim AS prod
LABEL org.opencontainers.image.title="Atrium API"
RUN apt-get update && apt-get install -y --no-install-recommends \
      calibre wget ca-certificates ffmpeg python3 \
 && rm -rf /var/lib/apt/lists/*
ARG YTDLP_VERSION=2026.12.12
ARG YTDLP_SHA256=64dc23fcd1838b1c085d20b4e60c63add7d8847f93348f58f28dc91ddf9a07cf
RUN wget -qO /usr/local/bin/yt-dlp \
      "https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp" \
 && echo "${YTDLP_SHA256}  /usr/local/bin/yt-dlp" | sha256sum -c - \
 && chmod 755 /usr/local/bin/yt-dlp
WORKDIR /app
COPY --from=proddeps /app/node_modules ./node_modules
COPY --from=proddeps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=builder /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder /app/packages/typeset/dist ./packages/typeset/dist
# The typesetter loads its fonts from here at run time (the package ships
# `dist` AND `assets`). Without them every LaTeX compile, and so every
# publish, fails inside the container.
COPY packages/typeset/assets ./packages/typeset/assets
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY apps/api/vendor ./apps/api/vendor
COPY package.json ./
COPY --parents apps/*/package.json ./
COPY --parents packages/*/package.json ./
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8788 \
    MALLOC_ARENA_MAX=2
RUN mkdir -p /app/apps/api/data /app/apps/api/library /app/apps/api/images/thumbnails \
      /app/apps/api/latex /app/apps/api/versions /app/apps/api/inbox \
 && chown -R node:node /app/apps/api/data /app/apps/api/library /app/apps/api/images \
      /app/apps/api/latex /app/apps/api/versions /app/apps/api/inbox
ENV LIBRARY_DATA_DIR=/app/apps/api/data \
    LIBRARY_FILES_DIR=/app/apps/api/library \
    THUMBNAILS_DIR=/app/apps/api/images/thumbnails \
    LATEX_PROJECTS_DIR=/app/apps/api/latex \
    DOCUMENT_VERSIONS_DIR=/app/apps/api/versions \
    INBOX_DIR=/app/apps/api/inbox
VOLUME /app/apps/api/data /app/apps/api/library /app/apps/api/images /app/apps/api/latex /app/apps/api/versions \
       /app/apps/api/inbox
EXPOSE 8788
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" || exit 1
USER node
CMD ["node", "apps/api/dist/server.js"]
