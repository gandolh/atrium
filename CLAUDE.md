# Atrium

A personal media gallery: books, music, video and notes, with per-person profiles inside accounts. React and
Vite on the web, Fastify and SQLite behind it, and its own typesetting engine for the LaTeX editor. Read
[corpus/index.md](corpus/index.md) first; the corpus schema is [corpus/CLAUDE.md](corpus/CLAUDE.md).

## Commands

- `npm run dev`: builds `shared` and `typeset`, then the web app, the API and the typeset watcher.
- `npm run check`: typecheck, lint, format check, conventions, tests. Run it before every hand-back.
- `npm run check` keeps going after a failing step and prints one line per step, then the end of each failure. The whole
  output stays in `node_modules/.cache/check/last.log`, so read that log rather than running the gate again. While you
  work, `npm run check:fast` and any test file you touched are enough; run the full gate once, after your last change.
- `npm run check:fast`: the typecheck, then ESLint on the changed files. The Stop hook runs it.
- `check:fast` runs neither the checked models nor the conventions check. After a change to a file that a model covers
  (`covers` in `.claude/skills/verify-*/model.json`), run `node vendor/house-style/bin/check-models.mjs run <model>`,
  then the same with `sync`; without both the full gate fails.
- One API test: `npm exec -w @ebook-reader/api -- node --import tsx --import ./test/setup.ts --test test/<file>`.
- One typeset test: `npm exec -w @ebook-reader/typeset -- node --test test/<file>`.
- `npm run format`: Prettier writes every file it covers (Markdown stays out).
- `npm run seed:user -w @ebook-reader/api`: a local account.

## Places that mislead

- `pretest` and `pretypecheck` build `shared` and `typeset` first, so a clean checkout needs no manual build.
- `.env` sits at the repo root, not in `apps/api/`.
- The internal scope `@ebook-reader/*` stays on purpose (D32). The product is Atrium.
- The web app is served under `/atrium/`; Vite and the API take the path from the environment.
- Tests run on `node:test`, not vitest. `apps/docs` is a Docusaurus workspace outside every check here.
- The browser specs keep their rows between runs on one scratch database, so an invented title carries a tag of its run.
- `vendor/house-style/`, `apps/api/vendor/` and `apps/web/vendor/` are generated copies. Never edit them;
  `npm run house-style:sync` refreshes the first.

## Hard rules

- **No secrets.** Never write a password, token or key into the corpus or the repo.
- **No CI.** Don't add GitHub Actions, runners or other GitHub-specific automation.
- **Builders commit locally on `main`.** Pushing is the controller's job, after a secret scan.
- **Corpus changes are committed only when the owner asks**, except during a brief run, where each brief is committed with its corpus record.
- **Design gate:** every `apps/web` change meets the conformance checklist in
  [corpus/wiki/design.md](corpus/wiki/design.md).

## brief-board

Brief progress goes on brief-board. Run `brief-board guide` before you
start or resume a brief, and follow it.
