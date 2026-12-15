# Brief 47: The docs site drops TypeDoc

**Depends on:** nothing.

**Builder:** Sonnet: a dependency out, and the lines and links that named its pages.

**Before you start:** run `brief-board guide`.

Filed 2026-12-15 from the todo [typedoc-keeps-minimatch-10](../../todos/typedoc-keeps-minimatch-10.md).

## Context

`npm audit` reports two moderate findings, both `minimatch` 10.2.6 under `typedoc` 0.28.20 (GHSA-g3hv-75wg-m249,
GHSA-c859-jr93-m5j4), accepted in [dependency-audit.md](../../wiki/dependency-audit.md). No 10.x carries the fixes,
and typedoc 0.28.20, the newest (2026-07-05), breaks on minimatch 11.

On 2026-12-15, typedoc 0.28.20 on minimatch 11.0.13 was run against this repo's `apps/docs/typedoc.json` (output to a
scratch folder): it failed in `expandPackages` with `mini.matchOne is not a function`. typedoc's own glob calls
`matchOne` whenever it walks into a subfolder, so an override can't work here. No more widely used generator
replaces it (Microsoft's API Extractor is heavier and made for libraries). Asked the same day, the owner chose to
drop typedoc (rejected: waiting for a typedoc release, keeping it in some repos).

What goes is the generated "packages reference" at `/atrium/docs/reference/`, TypeDoc over `@ebook-reader/shared`
and `@ebook-reader/typeset`. The pages rendered from the corpus, the route table and the database schema stay.

| Where | Today | To |
|---|---|---|
| `apps/docs/package.json` | `typedoc` 0.28.20 in devDependencies; `"ref": "typedoc"`; `docs` runs `npm run ref` | all three go |
| `apps/docs/typedoc.json` | the settings | deleted |
| `apps/docs/.gitignore:8-9`, `.prettierignore:14` | `static/reference/` and its comment | the entries go |
| `apps/docs/tsconfig.json:3` | excludes `static/reference` | without it |
| `apps/docs/sidebars.ts:23` | the "Packages (TypeDoc) ↗" link | the link goes |
| `apps/docs/docs/index.mdx:40-43` | "The packages reference is TypeDoc over …, so the contracts … cannot drift" | the sentence goes; "everything else is corpus or generated" names only what is still generated |
| `docs/getting-started.md:131` | "and generates a TypeScript reference with TypeDoc" | that clause goes |
| `corpus/wiki/dependency-audit.md:23, 25-35` | the 2 findings, and "Accepted: minimatch under typedoc" with its `audit-accepted: minimatch@10.2.6` line | 0 findings; the section is replaced by one dated line saying typedoc was dropped on the owner's call |

## Decisions

All settled. None is open.

- **typedoc goes, with everything that exists only for it.** Nothing replaces the reference.
- **`npm uninstall typedoc --workspace apps/docs`**, so the lockfile drops it and the nested minimatch 10.
- **The `debian@12` acceptance in the same page stays.** It is about the image, not npm.
- **History stays.** Done briefs and past log entries keep naming TypeDoc.

## What to do

1. The table's edits, and `npm uninstall typedoc --workspace apps/docs`.
2. `npm ls minimatch` shows no 10.x, and `npm audit` reports 0.
3. `git grep -n -i "typedoc\|/reference/" -- ':!corpus/briefs/done' ':!corpus/log.md' ':!package-lock.json'` finds
   nothing that describes today.
4. `npm run docs --workspace apps/docs` builds, and `apps/docs/dist/` has no `reference/` folder.
5. `npm run check`.

## Files you OWN

- The files and lines in the table, `package-lock.json`
- `corpus/wiki/status.md`, `corpus/log.md` (the todo is already marked promoted)

## Files you must NOT touch

- The web app, the API, the packages and every other dependency
- Done briefs and past log entries

## Acceptance

- `npm audit` reports 0, and `npm ls minimatch` lists no 10.x.
- Step 3's grep finds nothing current; `npm run docs --workspace apps/docs` exits 0.
- `npm run check` exits 0 with the same test count as before.
- The outcome names the owner step: `node cli.ts atrium-docs deploy` from vps-deploy.
- `bash corpus/lint.sh` is clean.

## Outcome (2026-12-15)

Built in 4ec57e8. `typedoc`, its `ref` script, `typedoc.json`, the `static/reference/` ignore lines, the tsconfig exclude, the sidebar link and the two sentences that named it are gone. `npm uninstall typedoc --workspace apps/docs` took 14 lockfile entries with it (mini-shiki and its four nested packages, vscode-textmate, markdown-it with linkify-it, mdurl, uc.micro, punycode.js, typedoc and its nested minimatch 10.2.6) and nothing else. `apps/docs/package.json` also lost "reference generated from the TypeScript" from its description. The `index.mdx` sentence now reads "Everything else is rendered from the corpus, and the diagrams are compiled from their JSON sources."

- **Audit:** `npm audit` reports 0 vulnerabilities and `npm ls minimatch` lists no 10.x. [dependency-audit.md](../../wiki/dependency-audit.md) says so in one dated section; the `debian@12` acceptance stays.
- **Grep:** step 3's `git grep` finds only this brief and the todo that was promoted to it; the old `static/reference/` folder, untracked once its ignore line went, was deleted.
- **Docs build:** `npm run docs --workspace apps/docs` exited 0, and `apps/docs/dist/` has no `reference/` folder.
- **Tests:** typeset 647, API 216, web 18 before (brief 46's outcome) and after. The first full run failed once on `jukebox.test.ts` ("the long-poll answers within a second…", waited 7744 ms against a 7000 ms bound, on a loaded machine); that file passes alone (29 of 29) and the second full run passed.

**Checks run:** `npm run check` exit 0 (second run; first run exit 1 on the timing test above), `npm run docs --workspace apps/docs` exit 0, `npm audit` 0, `bash corpus/lint.sh`. **Owner steps:** `node cli.ts atrium-docs deploy` from vps-deploy.
