# Changelog

house-style's versions, newest first. Each section is the upgrade note for a
repo moving to that version: what changed, and what to fix before syncing it.
Tags are `house-style-v<version>`.

## 1.11.2 (2026-12-22)

Fixes `check-models`, where two runs of TLC at once could write the same file in the system's temporary folder and one
ended in "did not finish". Each run has a temporary folder of its own now. No rule, preset, pin or `houseStyle()`
default changed.

To move a repo from 1.11.1:

1. `npm run house-style:sync -- house-style-v1.11.2`.
2. Drop a `JAVA_TOOL_OPTIONS=-Djava.io.tmpdir=...` put in front of a model run for this.

## 1.11.1 (2026-12-22)

Fixes rule 11 in `check-base-ui`, which missed three kinds of native dialog. No rule, preset, pin or `houseStyle()` default
changed.

- `a ? confirm("Delete?") : false` was read as a definition, because a colon follows the call.
- After `useState({ alert: false })` every `alert("x")` in the file passed: any object argument counted as a parameter.
- A prop renamed away (`{ confirm: sure }`) still counted as a local `confirm`.

A plain parameter and a prop with a default, `(confirm) =>` and `{ alert = log }`, are the file's own names now, so they
no longer report.

To move a repo from 1.11.0:

1. `npm run house-style:sync -- house-style-v1.11.1`.
2. `npm run check:conventions`. A new rule 11 finding is a native dialog that was always there.

## 1.11.0 (2026-12-22)

Ships `bin/check-models.mjs`, for a repo with a TLA+ model of its own code in `.claude/skills/verify-<subsystem>/`. No
rule, preset, pin or `houseStyle()` default changed, and in a repo without a model the script says so and exits 0.

- With no argument it fails when a file a model covers, or the model, changed since someone confirmed it. No Java.
- `run [<skill>]` checks every config with TLC 1.7.4 and compares the result with the one `model.json` records.
  `sync <skill>` does that and records the covered files' contents. Both need Java 11 or later.

The rules for writing a model are in the house-style skill's `references/state-machines.md`.

To move a repo from 1.10.0 or 1.10.1:

1. `npm run house-style:sync -- house-style-v1.11.0`. From 1.10.0, do 1.10.1's step 2 too.
2. With its first model, a repo adds `&& node vendor/house-style/bin/check-models.mjs` to `check:conventions`.

## 1.10.1 (2026-12-22)

Fixes the scanner both checkers read source through (`maskSource`). It took an apostrophe in JSX text (`don't`,
`{name}'s`, `</b>'s`) for the start of a string, which hid the rest of that line. So `check-base-ui` missed what came
after it: rule 18 did not report `outline-none` and `focus-visible:outline-2` split over a `cn()`, for one. A quote that
touches a word, a `}` or a closing tag is now read as text. No rule, preset, pin or `houseStyle()` default changed.

To move a repo from 1.10.0:

1. `npm run house-style:sync -- house-style-v1.10.1`.
2. `npm run check:conventions`. A new finding sits on a line with an apostrophe in its text, and was always there.

## 1.10.0 (2026-12-21)

Ships `bin/check-fast.mjs`, the ESLint half of `check:fast`, so a repo stops carrying its own copy. No rule, preset, pin
or `houseStyle()` default changed, so a sync adds no findings.

On 2026-12-21 there were 23 copies of that script in two shared forms (15 without `--relative`, 5 with it) and three of
a repo's own (imbatranimOS adds a turbo typecheck, presentation-sites picks workspaces, Lectern skips `vendor/`). The
vendored script is the `--relative` form: ESLint on the JS and TS files (`.js`, `.jsx`, `.ts`, `.tsx` and their `c` and
`m` variants) that `git diff --name-only --relative HEAD` and the untracked files name, skipping any that no longer
exist. It exits 0 when none is left, otherwise with ESLint's exit code. At a repo's root it does what the other form
does, and from a folder inside the repo it sees that folder's own paths. It runs no typecheck: the repo's `check:fast`
keeps `npm run typecheck && ` in front, because each repo's typecheck differs.

To move a repo from 1.9.0:

1. `npm run house-style:sync -- house-style-v1.10.0`.
2. `check` calls `node vendor/house-style/bin/check.mjs` with the repo's own steps, and the repo's own
   `scripts/check.mjs` goes (1.4.0's steps 2 and 3, which most repos skipped).
3. `check:fast` is `npm run typecheck && node vendor/house-style/bin/check-fast.mjs`, and the repo's own
   `scripts/check-fast.mjs` goes, when it is one of the two shared forms. A repo whose copy does more (imbatranimOS,
   presentation-sites, Lectern) keeps its own.
4. knip: a repo whose `entry` lists `scripts/*.{js,mjs,ts}` only to keep `check-fast.mjs` used can drop that line
   when the folder has nothing else.
5. `npm run check`, then `npm run check:fast` with one file changed.

## 1.9.0 (2026-12-14)

Two pins move, for known faults in what they bring. No rule, preset, `houseStyle()` default or `tsconfig.base.json` flag
changed.

| Package | 1.8.0 | 1.9.0 | Brings |
|---|---|---|---|
| `eslint` | 10.9.1 | 10.17.0 | `minimatch` 11 in place of 10, `file-entry-cache` 11 |
| `typescript-eslint` | 8.72.2 | 8.75.0 | `minimatch` 11 |

With `cross-spawn` moved to 7.1.2 in the lockfile, `npm audit` in `house-style/` goes from 10 findings (1 critical, 9
moderate) to 0. None was a hole in an app: `minimatch` can be slowed by a crafted pattern, and the patterns are our
own; `cross-spawn` (critical) is about Windows command lines, and the lint runs on Linux. They showed up as 8 to 10
findings in every repo's `npm audit` and buried the ones that count. `typescript-eslint` 8.75.0 still supports
TypeScript below 6.1.

What reports more. From the release notes of ESLint 10.10 to 10.17 and typescript-eslint 8.73 to 8.75, four rules of
`js.configs.recommended` catch a case they missed: `no-unexpected-multiline` (a regex with the `d` or `v` flag),
`no-unsafe-finally` (a labelled `continue`), `no-obj-calls` (`globalThis`) and `no-unsafe-optional-chaining`
(`yield*`). ESLint 10.17 also matches node types in selectors without regard to case, which our
`no-restricted-syntax` list doesn't depend on. typescript-eslint's `recommended` reports nothing new; its new rule
(`no-unsafe-class-instance-assignment`) isn't in it.

Checked on scratch copies on 2026-12-14, each synced to 1.9.0 with the steps below: newspapper, atrium, game-engine,
3D-sandbox and imbatranimOS lint with no new finding (0 in each; their counts before and after are the same
warnings). None has to fix anything.

To move a repo from 1.8.0 (a repo on 1.7.0 can skip 1.8.0; read both notes):

1. `npm run house-style:sync -- house-style-v1.9.0`.
2. Set `"eslint": "10.17.0"` and `"typescript-eslint": "8.75.0"` in the `package.json` that pins them (the sync's
   `--check` lists each pin that differs).
3. `npm install`, then `npm update minimatch cross-spawn`.
4. `npm run check`.

Where another package keeps `minimatch` 10 at the top of `node_modules` (`glob` 13 under `@fastify/static`,
`typedoc`), `eslint-plugin-import-x` shares that copy and the audit still lists `minimatch`. That copy belongs to the
other package, and the repo's own security brief moves it with an override. Seen in newspapper, atrium and
imbatranimOS.

## 1.8.0 (2026-12-14)

One new error. No pin, `houseStyle()` default, preset rule or `tsconfig.base.json` flag changed.

- **`check-base-ui` rule 18, as an error.** `outline-none` or `outline-hidden` beside a focus variant of an outline
  width (`focus-visible:outline-2`, `focus:outline-[3px]`, `focus-visible:outline`) with no outline style of that
  variant. Tailwind 4's reset sets `--tw-outline-style: none` and the width draws in that style, so the ring is never
  shown. Lectern lost every focus ring this way. The checker reads one string literal, or all the strings inside one
  `cn(…)`, `clsx(…)`, `cva(…)` or `className={…}`. It leaves alone a reset with no width, a width on a pseudo-element
  (`focus-visible:after:outline-2`), `ring-*` and test files. The message is `rule 18: outline-none hides the
  focus-visible:outline-2 ring, which takes its outline style, none: delete outline-none`.
- **The base-ui skill's rule 18 and `references/conversion-traps.md`** have the compiled CSS.

To move a repo from 1.7.0:

1. `npm run house-style:sync -- house-style-v1.8.0`.
2. `npm run check`. For each rule 18 error, delete `outline-none` (or `outline-hidden`) from that class list: a browser
   draws no outline without `:focus-visible`, so a mouse click still shows none. Keep the reset only on an element
   that takes focus from a script and shows no ring (a `main`, a dialog's panel); it has no width beside it and isn't
   reported. On 2026-12-14 the rule found 26 places in educational-platform, 5 in 3D-sandbox, 3 in atrium and 1 in
   shelfmark, and none in any other repo.

## 1.7.0 (2026-12-11)

No rule, pin, `houseStyle()` default or `tsconfig.base.json` flag changed. A dependency's install script now runs only
when the repo approves it. The house's `.npmrc` gains `strict-allow-scripts=true`, and a repo adds the same line to its
own: npm 11.19.1 then fails `npm ci` with `ESTRICTALLOWSCRIPTS` on any dependency with an install script that the root
`package.json`'s `allowScripts` doesn't name, and skips the scripts of those it names `false`. The repo's own scripts
(`prepare`, `pretest`, a root `postinstall`) still run. On Linux, three of the estate's packages need their script:
`better-sqlite3` up to 12.x, `node-pty` and `electron`. The library's corpus page `wiki/install-scripts-2026-12.md`
has the count and the reasons.

To move a repo from 1.6.0:

1. `npm run house-style:sync -- house-style-v1.7.0`.
2. Add `strict-allow-scripts=true` to the `.npmrc` beside each `package-lock.json`: npm reads it from the folder of
   the nearest `package.json` only, so a subfolder project needs its own line.
3. `npm ci --ignore-scripts`, then `npm install-scripts ls`: the packages with an install script.
4. `npm install-scripts approve <name>` for each one that needs its script (the house-style skill's adoption reference
   lists them), then `npm install-scripts deny --all`. Both write `allowScripts` in the root `package.json`.
5. `npm ci`, then `npm run check`. Commit `.npmrc` and `package.json` together.

An approval is pinned to the version (`better-sqlite3@12.11.1`), so a bump fails the next `npm ci` until it is
reviewed: install the new version with `--ignore-scripts`, run `npm install-scripts approve <name>`, then `npm ci`.

## 1.6.0 (2026-12-01)

No rule, pin, `houseStyle()` default or `tsconfig.base.json` flag changed. The shipped files lose their comments under
the house style's new rule 24 (no comments, from pstack's no-comments rule): `eslint.config.js` no longer carries each
rule's reason (the skill's rule table does), and the checkers in `bin/` and the dependency-cruiser and Prettier configs
lose their narration. A lowered rule or a tsconfig flag left off now gets a corpus todo instead of a dated comment.

To move a repo from 1.5.0:

1. `npm run house-style:sync -- house-style-v1.6.0`.
2. `npm run check`. Nothing should change; the copy only loses comments.

## 1.5.0 (2026-11-25)

One new error, from the owner's report that picking Dark in one app turned the others dark. Apps served under a path of
the shared domain share one `localStorage`, and seven of them kept the colour mode under the same bare key, `theme`,
copied from the base-ui skill's `theme.md`: brief-board, Mercatus (comercial-website), Gazette, Lantern, ro-housing,
Wicket and Solstice (3D-sandbox). Satchel and Ward are on their own hosts, so nothing collides there, but Satchel keeps
the bare key and Ward may; the rule is one for every app, so both rename. No pin, `houseStyle()` default,
`tsconfig.base.json` flag or preset rule changed.

- **`check-base-ui` rule 14, as an error.** A bare `"theme"` storage key in source: `localStorage.getItem` or
  `setItem` called with the literal `"theme"` (single, double or backtick quotes), or a constant whose name ends in
  `KEY` set to it. The message is `rule 14: a bare "theme" storage key is shared by every app on the domain; use
  "<app>.theme"`. Test files are skipped, as for the other rules.
- **The legacy read passes.** The literal is allowed inside a function or constant whose name contains `legacy`
  (`readLegacyTheme`, `LEGACY_THEME_KEY`, `LEGACY_KEY`), which is the one-time carry-over from the bare key. A read
  through a constant (`getItem(LEGACY_KEY)`) never carries the literal. The check reads only code files (`.ts`, `.tsx`, `.js`,
  `.jsx` and the module variants) under the web roots, so the boot script in `index.html` is not scanned.
- **The base-ui skill's rule 14 and `references/theme.md`** now say the key is `<app>.theme`, with the carry-over in the
  boot script and the store.

To move a repo from 1.4.0:

1. `npm run house-style:sync -- house-style-v1.5.0`.
2. `npm run check:conventions`. A repo with a rule 14 error renames its key in the same change: `<app>.theme`, where
   `<app>` is the app's path name on the shared domain (the app's name on its own host), with the carry-over from the
   bare key shown in `skills/base-ui/references/theme.md`.
3. A repo that keeps a bare key on purpose lists it as a `conventions.json` exception with its reason.

An app does not need 1.5.0 to do its own rename: the rename passes the check on 1.4.0 and on 1.5.0. Syncing first only
makes the error appear, so an unrenamed app that syncs first fails `check:conventions` until it renames.

## 1.4.0 (2026-11-25)

Ships the one-pass gate runner and the two cache flags that 24 repos already run from their own copies, so the next
sync or adoption doesn't undo them. No pin, rule, `houseStyle()` default or `tsconfig.base.json` flag changed, so a
sync adds no findings and `sync --check` has no base-flag change to miss.

- **`bin/check.mjs`, the gate runner** (new). It runs the npm scripts it is given one after another, keeps going after
  a failure, prints a line per step with its time, then the last 40 lines of each failure, and keeps the whole output
  in `node_modules/.cache/check/last.log`, one block per step. Exit 0 when every step passed, 1 when one failed, 2
  for an unknown or missing step name. Each step runs in its own process group, so a timeout or Ctrl-C stops the
  whole step. Steps joined by `+` run side by side and the groups one after another (`typecheck+lint test`); a repo
  that never writes `+` gets what the old per-repo copies did. It is imbatranimOS's variant, the superset of the
  other 23 copies.
- **Prettier's cache, in its own folder.** `format:check` is
  `prettier --check . --cache --cache-location node_modules/.cache/prettier-check/.prettier-cache`. Prettier's
  default cache dies on every save, because the formatter hook runs Prettier without `--cache`, which deletes it.
- **dependency-cruiser's cache.** `depcruise <roots> --cache node_modules/.cache/dependency-cruiser` in
  `check:conventions`. It invalidates when the files, arguments or filters change.
- **The docs** (the skill's scripts table, `references/adoption.md` §3 and §7, this folder's README) now give
  `check`, `format:check` and `check:conventions` as the repos run them, not as an `&&` chain and a bare
  `prettier --check .`.

To move a repo from 1.3.0:

1. `npm run house-style:sync -- house-style-v1.4.0` (from the app's folder in a multi-project repo).
2. Point `check` at the vendored runner with the repo's own step list, for example
   `node vendor/house-style/bin/check.mjs typecheck lint format:check check:conventions test`.
3. Delete the repo's own `scripts/check.mjs` (`tools/check.mjs` in imbatranim-apps).
4. Add the two cache flags where they are missing, keeping the repo's own globs and roots: `--cache --cache-location
   node_modules/.cache/prettier-check/.prettier-cache` on `prettier --check`, and
   `--cache node_modules/.cache/dependency-cruiser` on `depcruise`.
5. `npm run check`, and read `node_modules/.cache/check/last.log` if it fails.

## 1.3.0 (2026-11-13)

The owner's `domain/` root (2026-11-13) and the findings of the server and UI
waves that were defects. Two new preset rules and three checker changes can
add findings; everything else loosens a false positive, adds an opt-in option
or documents. No pin, plugin, `houseStyle()` default or `tsconfig.base.json`
flag changed, and no existing finding's message changed, so an exception's
`match` keeps matching. A read-only dry-run of the 1.3.0 checkers on 21
adopters, and of the preset on 20 of them with each repo's own rules and
options (game-engine's didn't run from a scratch config), found what the list
below names.

- **`domain/`, and two preset rules** (wzd_auth). The code structure gains
  `domain/<name>/` beside `features/`, `plugins/`, `db/` and `lib/`, for code
  several features share that isn't pure (wzd_auth's tokens, grants and OIDC
  provider). `.dependency-cruiser.cjs` adds, as errors:
  - `domain-not-to-features`: a module under the root's `domain/` never
    imports a feature.
  - `app-through-feature-index`: `app.ts` (any of `.ts`, `.mts`, `.cts`,
    `.js`, `.mjs`, `.cjs`) reaches a feature through its `index` only;
    `feature-through-index` starts inside `features/` and didn't see it.

  Both leave a feature's own `domain/` folder and `app.ts` alone
  (`from.pathNot: "(^|/)features/"`). **May fire:** imbatranim-apps'
  `server/src/app.ts` imports `features/dwg/convert.ts`,
  `features/dwg/routes.ts` and `features/health/routes.ts`: three
  `app-through-feature-index` errors until it imports them from each
  feature's `index.ts`. No other adopter's `app.*` reaches past an index, and
  sports-app's `client/src/domain` imports no feature. **Can delete:** a
  repo's own rule with the same name merges into the preset's, and its `from`
  and `to` replace the preset's, so wzd_auth's two rules keep working as they
  are; wzd_auth deletes its `app-through-feature-index` (the preset's is the
  same rule) and keeps its `domain-not-to-features` until its domain folders
  move under `api/src/domain/`. sports-app keeps `plugins-without-features`:
  the preset has no plugin rule.
- **`check-structure` rule 3, `NODE_ENV` in a string** (SocialEvents 17,
  public-resource-map 05, comercial-website 13). A message that names
  `NODE_ENV` (`"NODE_ENV is not read: set LOG_PRETTY"`, or `"unset 'NODE_ENV'
  first"`) is no longer a finding; a string that is the name alone (`process.env["NODE_ENV"]`,
  `env("NODE_ENV")`) still is. `config.ts` still may not read it (the
  code-structure skill's rule 3). In comercial-website's `config.ts` the
  exception still covers the real read; the refusal message on the next line
  is no longer a finding. An exception that covered only such a message now
  covers nothing (no warning, its path exists): delete it.
- **`check-structure` rule 3, the default env reader** (newspapper 11). Without
  `"env"` in `conventions.json`, the reader was any `config.*` at any depth, so
  a second `config.ts` read `process.env` unflagged. It is now the `config.*`
  at the top of each server and shared root; one further down gets a new
  message, "reads process.env in a config file below the root: <root>/config.ts
  is the one reader, so take the setting from it". **May fire:** no adopter
  has one today. ESLint's `env` default (`**/config.ts`) is unchanged:
  `check-structure` is the stricter gate.
- **`check-structure` rule 6, a computed path** (satchel 04, imbatranim-apps
  10). A route whose path isn't a literal (`app.get(routes.x.path, handler)`,
  `app.get(SOCKET_PATH, { websocket: true }, handler)`, a template starting
  with `${`) is read on `app`, `fastify`, `instance`, `server`, `scope`,
  `router`, or a name the file registers a literal route on, never on
  `cache.get(key, fallback)`. A quoted string that isn't a path, and a class or
  token (NestJS's `app.get(ConfigService<Env, true>)`), are no route. The
  message names the expression: `GET routes.x.path declares no schema: …`.
  **May fire:** wzd_auth's `api/src/oidc/interaction.ts`, four GET routes on
  `` `${INTERACTION_INTERNAL_PREFIX}/…` `` with no schema (`/:uid`,
  `/:uid/continue`, `/:uid/client` and `/:uid/abort`; this note first said
  three, and wzd_auth's sync on 2026-11-19 found the fourth); they hand the uid
  to `uidParams.safeParse` on purpose, so wzd_auth adds an exception per route
  with the message's start as `match`, or declares `params`. imbatranim-apps' WebSocket route was already excepted.
- **`check-structure` rule 6, a helper given validated input** (atrium 04,
  wzd_auth 06). A `parse…` or `validate…` helper of the route's own given a
  property of the input (`parseRange(request.headers.range, size)`) is no
  longer a hand parse. Still findings: any request input given to a `parse`,
  `safeParse` or `validate` (a schema's own, `X.parse(request.body.x)`, or a
  bare one, with `Async` too), and a whole `request.body`, `query`, `params`
  or `headers` given to any `parse…` or `validate…` helper. **Can delete:**
  atrium's `parseRange(` exception; imbatranimOS's
  `files.controller.ts:137` finding is gone.
- **`check-base-ui` rule 9, an icon child** (postern 02 and 03). A trigger's
  first child that the file imports from `lucide-react`, `react-icons/*`,
  `@phosphor-icons/react`, `@heroicons/react/*`, `@tabler/icons-react` or
  `@radix-ui/react-icons`, or one named `Icon` or `…Icon`, is skipped.
  postern's two rule-9 warnings go.
- **`houseStyle({ tailwind: { ignore } })`** (comercial-website 12): regex
  patterns passed to `better-tailwindcss/no-unknown-classes`' `ignore`, for a
  hook-only class, an icon font's classes or a dead plugin's. Without it the
  rule is unchanged. **Can delete:** comercial-website's `frontend` block that
  overrides the rule (`ignore: ["material-symbols-outlined"]`) moves into
  `tailwind.ignore`. The rule stays an error in
  test files: a fixture's class is a real one.
- **`check-structure`'s banner** names the preset's new rules; its rule numbers
  and output format are unchanged.
- **Documentation:** `match` is a substring of the finding's source line or of
  its message, so write the whole message or a part of the line no other
  finding shares (lantern's and brief-board's `"match": "GET /"` matches every
  GET route without a schema in its file); the code-structure skill's example
  had the trap. A preset rule scoped to one folder (`no-circular` a warning in
  `web/` only, Shelfmark 08), tested; a classic script in `web/public`
  (Postern 03); a stylesheet test with Tailwind and Playwright in a repo
  without it (Wicket 12, Lantern 17); `"stylesheet": "index.css"` in a harness
  brief's `conventions.json`.
- **Declined or left for the owner,** with the reason in the library's brief
  31: a co-location rule for tests; `NODE_ENV` in `config.ts`; matching the
  source line by default (it would silently un-except existing entries);
  per-root `ui` and `stylesheet` (a format change); a two-token `color-mix`
  (a blend is a token); a rule 7 motion warning (a new check); a per-rule count
  for rule 5 (the summary has one); Tailwind's unseen strings and a
  conflicting-class rule; failing on knip's unused exports (the owner,
  2026-11-13: they stay warnings); a check for `prefers-color-scheme`; and
  sports-app's plugin rule in the preset.

To move a repo from 1.2.0:

1. `npm run house-style:sync -- house-style-v1.3.0` (from the app's folder in a
   multi-project repo), and commit the copy with steps 2 and 3, so no commit is
   red.
2. `npm run check:conventions`, then answer each new finding the list above
   names for the repo: wzd_auth's four interaction routes, imbatranim-apps'
   three `app.ts` imports.
3. Delete what the list says the repo can: wzd_auth's own
   `app-through-feature-index`, atrium's `parseRange(` exception, an exception
   that covered only a message naming `NODE_ENV`, comercial-website's
   `no-unknown-classes` block (into `tailwind.ignore`).
4. `npm run check`.

## 1.2.0 (2026-11-11)

Folds in what the 23 repos that adopted 1.1.0 reported. It loosens, adds
opt-in options, fixes crashes and documents: it tightens no default, adds no
plugin and changes no pin, and `tsconfig.base.json` is unchanged (so
`sync --check` has no base-flag change to miss in a hand-kept base). The one
exception to "a re-sync turns nothing red" is the `no-standalone-expect`
change below, whose unused-directive warnings the sync's own commit deletes. A
repo on 1.1.0 syncs `house-style-v1.2.0`, then runs `npx eslint .`; the list
below says what each change does to it and what it can delete.

- **`houseStyle({ scripts: [] })` no longer crashes** (ro-housing,
  public-resource-map, shelfmark). A block whose `files` would be empty is left
  out, where ESLint refused it ("files: Expected value to be a non-empty
  array"). With `scripts: []` the scripts block goes, and the console block
  stays only when `console` names files; with `tests: []` there is no vitest
  block.
- **One idea of a test file, in two widths** (wzd_auth, imbatranimOS). The test
  relaxations (`house-style/tests`: `!` as a warning, `n/no-process-env` off,
  and now `no-console` off) reach everything `check-structure`'s `isTestFile`
  counts: `*.test.*`, `*.spec.*`, jest's `*-spec.*` (NestJS's
  `app.e2e-spec.ts`), and every file under a `test`, `tests`, `__tests__`,
  `testing` or `e2e` folder, plus the `tests` and `playwright` options. The
  vitest block keeps exactly the `tests` option (default unchanged), minus
  `playwright`: a helper in a test folder isn't a test file, and a Playwright
  spec isn't a vitest file. A test keeps the two definitions in step. A repo
  that listed a test folder or a test helper in its own `process.env` or
  `console` block can delete it. imbatranimOS's `tests` entry
  `apps/backend/test/**` is no longer needed for the relaxations, but dropping
  it also takes the vitest rules off its jest e2e specs, so that is a choice,
  not a pure retirement.
- **`no-console` is off in the test relaxations** (atrium): tests stub and
  assert on `console.error`. atrium can drop its `tests` option (it is
  `vitest: false`, and both globs are built in now) and the `console` entries
  `"**/test/**"` and `"**/*.test.{ts,tsx}"`; imbatranim-apps drops
  `packages/shared/test/fixtures/**` from its `imbatranim-apps/build-env` block;
  wzd_auth drops `shared-library/src/testing/ward-harness.ts` from
  `ward/library-process-env-warns`.
- **`playwright` option** (postern): globs of Playwright specs, default `[]`.
  They get the test relaxations, and the vitest block ignores them (only when
  the list isn't empty). A repo that doesn't pass it sees no change. postern,
  in its `eslint.config.js`: `scripts: ["dev", "web/e2e"]` becomes
  `["dev"]`; delete `tests: ["**/*.test.{ts,tsx}"]`, add
  `playwright: ["web/e2e/**"]`, and delete the `postern/test-helpers` and
  `postern/e2e-specs` blocks. public-resource-map deletes its `prm/e2e` block.
- **`vitest/no-standalone-expect`** (wzd_auth, postern) is `["error",
  { additionalTestBlockFunctions: ["beforeAll", "beforeEach", "afterAll",
  "afterEach"] }]`, so an `expect` in a hook is fine, and so is one in a plain
  function or an arrow helper. An `expect` in a class method is still flagged:
  an assertion helper is a plain function. **Upgrade note:** with the hooks
  counted, an existing `// eslint-disable-next-line vitest/no-standalone-expect`
  on an `expect` in a hook becomes an "Unused eslint-disable directive"
  warning. After the sync, delete every such directive ESLint reports as
  unused, in the same commit as the sync, so no commit is red: postern has 9
  (keep its class-method one), imbatranimOS 1 (in an `afterEach`, in
  `apps/core/src/modules/marketplace/kitHooks.test.tsx`) and game-engine 1 (in
  `tools/hollow-sim/src/rationalizer/claude-rationalizer.test.ts`), and
  game-engine's `--max-warnings` cap would otherwise be broken.
- **dependency-cruiser**: `not-to-unresolvable` also allows React Router's
  generated `./+types/<route>` imports. public-resource-map can delete its
  override of that rule (it keeps `options.tsConfig`).
- **Astro's virtual modules** (Churchix, presentation-sites): `not-to-unresolvable`'s
  `pathNot` is now `["^virtual:", "^astro:", "(^|/)\\+types/"]`, so an import of
  `astro:content` or `astro:assets` is not an unresolvable edge. A repo's
  same-name `not-to-unresolvable` override that only allowed `astro:` can go.
- **conventions.json `env`** (just-a-bot): globs from the repo root of the
  files `check-structure`'s rule 3 lets read `process.env`. It replaces the
  default (any `config.{ts,js,mts,cts,mjs,cjs}`), as ESLint's `env` option
  does, and `NODE_ENV` stays a finding everywhere. Only `*` and `**` are globs
  (no braces, `?` or `[]`) and a plain path also covers what is under it, so an
  ESLint `env` list doesn't always copy over verbatim. With `env` set, rule 3's
  message reads "outside the env reader (<globs>)", so an exception whose
  `match` says "outside config.ts" stops matching; without it the message is
  unchanged. A malformed `env` exits 2 in both checkers, and the schema lists
  it. just-a-bot replaces its rule-3 exception for `shared/src/env.ts` with
  `"env": ["shared/src/env.ts"]`; SocialEvents adds `"env":
  ["server/src/config/env.ts"]`; brief-board may mirror its ESLint `env` as
  `"env": ["**/config.ts", "cli/src/index.ts"]`.
- **One `tsconfigRootDir`** (imbatranimOS). A repo that imports
  `typescript-eslint` after `houseStyle()` and reads `tseslint.configs.*` got
  "No tsconfigRootDir was set, and multiple candidate TSConfigRootDirs are
  present" on its JavaScript files, because each read adds the folder of the
  nearest `eslint.config.*` as a candidate root. `houseStyle()` now returns a
  `house-style/tsconfig-root` block (no `files`) that sets
  `parserOptions.tsconfigRootDir` to the root. imbatranimOS deletes its
  `imbatranimos/tsconfig-root` block, and presentation-sites' `tsconfigRootDir:
  root` in its `presentation-sites/astro` block is redundant (keep `project:
  true`). **Upgrade note:** the returned array is now filtered and that block
  sits at index 1, so a repo that indexes into the array rather than spreading
  it should pick blocks by `name`.
- **`check-structure` without a server root** (postern): no code change. It
  already skips default roots that don't exist; rule 11 runs on every root and
  rule 3 on `shared` ones. A repo with no server lists its Node folders under
  `shared` (postern: `"shared": ["jmap/src"]`) and appends `&& node
  vendor/house-style/bin/check-structure.mjs` to `check:conventions`. The
  argument is the repo root: `check-structure.mjs jmap/src` treats that folder
  as the repo and checks nothing.
- **`module: bundler` has no rule number** (sports-app): no code change. No
  checker reads a tsconfig's `module` setting, so there is nothing to except. A
  choice no checker reports is written in the repo's decisions page, not in
  `conventions.json`.
- **Declined as options** (documented as recipes instead): `consoleAllow`, a
  per-folder `no-console` or `n/no-process-env`, and `recommendedTypeChecked`
  for a NestJS folder (a repo's own block after `houseStyle()` does each); a
  `node` root kind (a Node app with no server is a `shared` root); an Astro
  preset and `eslint-plugin-react-refresh` (each would make every adopter
  install a plugin); `exactOptionalPropertyTypes` in the base (a documented
  opt-in); the sync writing a hand-kept base tsconfig or a workspace's `^`
  range (it stays report-only); and counting a type-only import out of
  dependency-cruiser (it counts on purpose).
- **The hooks:** no change. The plugin's 0.42.0 carries these notes.
- **Documentation:** the README, the adoption reference, the skill and a new
  recipes reference say what the repos found. The two widths, `playwright`,
  `env` in `conventions.json`, `+types` and `no-standalone-expect`; rules-file
  names as examples; `scripts` takes folders and folder globs; knip
  `ignoreBinaries` and `ignoreWorkspaces`; what the sync can't see (a hand-kept
  base, a workspace's `^` range, a missing `save-exact`); the formatter hook's
  nearest config; `/* global */` in `.mjs`; `res.json<T>()` against
  `res.json() as T`; adoption order (knip config first, dependency-cruiser and
  `check:conventions` together); test globs with extensions; `tsc` after
  every `eslint --fix` and the ways its autofixes broke code; `tsc -b` build
  info and the per-workspace incremental typecheck; dependency-cruiser's
  `options.exclude`, `tsConfig`, type-only imports and hoisted pins; `env`
  and a later block's `ignores`; assertion helpers and supertest's
  `**.expect`; `typed.project` for `tsconfig.test.json`; tsx repos and
  `verbatimModuleSyntax`; `prettier.config.mjs` and a CommonJS `knip.config.js`
  in a typeless root; `.claude/settings.local.json` in `.prettierignore`;
  ESLint 10's `no-useless-assignment` and `preserve-caught-error`; the image
  cost of the pins (`npm ci --omit=dev`); the parameter-property field order
  (at the top of the class, checked with esbuild and tsc); a third reason to
  keep a hand-kept tsconfig base; per-folder blocks, `react-refresh`, a Node
  app with no server and an Astro repo's recipe; counting
  `exactOptionalPropertyTypes`; and comparing YAML parsed in the bundle
  compare.

To move a repo from 1.1.0:

1. `npm run house-style:sync -- house-style-v1.2.0` (from the app's folder in a
   multi-project repo), and commit the copy together with step 2.
2. `npx eslint .`, then delete each `vitest/no-standalone-expect` disable
   comment ESLint reports as unused (the repos above).
3. Retire the adopter-local blocks and exceptions the notes above list for the
   repo, and turn on `exactOptionalPropertyTypes` where its count is 0.
4. `npm run check`.

## 1.1.0 (2026-11-11)

Folds in what the eight repos that adopted 1.0.0 on 2026-11-11 reported
(wicket, the todo app in mini-projects, 3D-sandbox, imbatranim-apps, Lantern,
SocialEvents, Satchel, Newspapper). A repo on 1.0.0 syncs `house-style-v1.1.0`,
runs `npx eslint --fix .`, then `npm run check`; the list below says what each
change does to it.

- **The sync's target** (`bin/sync.mjs`): the copy goes to the folder of the
  nearest `package.json` at or above the working directory, without going
  above the git toplevel. A repo with its `package.json` at the root is
  unchanged. An app in a subfolder of a multi-project repo now takes the copy
  in its own folder when the sync runs there, so mini-projects can drop its
  `scripts/house-style-sync.mjs` wrapper and its `GIT_CEILING_DIRECTORIES`
  setting. From a workspace folder that has its own `package.json`, the copy
  now goes to that workspace, not the repo root: run the sync from the root.
  The sync also refuses to run anywhere inside the library checkout.
- **`env` option** (`houseStyle()`): globs where `n/no-process-env` is off,
  default `["**/config.ts"]`, so nothing changes by default. A repo whose env
  reader is `config/env.ts` passes `env: ["server/src/config/env.ts"]` and
  deletes its own block for it. Tests, scripts and `*.config.*` stay exempt.
- **`assertFunctionNames` option**: the names `vitest/expect-expect` counts as
  assertions, default `["expect", "expectTypeOf"]`. A repo with helpers
  (`expectError`, `expectUnauthorized`, `expectPoint`) passes them and deletes
  its own `expect-expect` block.
- **`@typescript-eslint/no-import-type-side-effects`: error**, beside
  `consistent-type-imports`. With `verbatimModuleSyntax`, `import { type X }
  from "./a.js"` still emits `import {} from "./a.js"`. A repo that wrote
  all-inline type imports sees findings; `npx eslint --fix` turns them into
  `import type { X }`.
- **`defaultExports`**: `**/*.d.ts` joins the built-in config-file exemption,
  so an ambient `declare module` with `export default` needs no entry. A repo
  with that entry can drop it.
- **dependency-cruiser**: `not-to-unresolvable` allows `^virtual:` module ids
  (Vite virtual modules). A repo with an override for them can drop it.
- **knip**: no change to the preset. knip drops a preset's top-level `entry`
  once a repo sets `workspaces`, so the preset can't carry
  `scripts/*.{js,mjs,ts}`; the README's sample lists it for the repo to add.
- **`check-structure` rule 11** (the file-size warning) skips test files, as
  rules 1, 3 and 6 do. A repo's long test files stop being warnings.
- **`check-base-ui` rule 5**: when the one stylesheet sits somewhere other
  than `styles/index.css`, the message names the `"stylesheet"` key in
  `conventions.json` as the way to declare it.
- **The Stop hook** (the plugin, 0.41.0): finds `check:fast` from the folders
  of the files the session saved, runs each distinct one once, and falls back
  to the working directory only when no saved file leads to one. An app folder
  in a multi-project repo no longer needs a scripts-only root `package.json`
  for the hook.
- **Documentation**: the README, the adoption reference and the skill say what
  the repos found. Two projects in one copy (pins in the folder that holds
  `vendor/house-style/`, knip `ignoreBinaries`); `check-fast` with
  `git diff --name-only --relative HEAD`; `projectService` and Vite solution
  tsconfigs; Playwright specs and the `tests` default; knip config names and
  `ignoreDependencies`; `format` until `format:check` passes; anchored
  `.prettierignore` entries; when a repo keeps its own tsconfig base; turning
  `no-unnecessary-type-assertion` off until `noUncheckedIndexedAccess` lands;
  the vitest and `react-hooks` notes; merging a `forbidden` entry by name;
  `console` against `scripts` against `env`; `no-restricted-syntax` selectors
  for `autoFocus` and a `<button>` without `type`, because `jsx-a11y` 6.10.2
  doesn't support ESLint 10; and `tsc` after a knip cleanup.

To move a repo from 1.0.0:

1. `npm run house-style:sync -- house-style-v1.1.0` (from the app's folder in a
   multi-project repo), and commit the copy.
2. `npx eslint --fix .`, then review the `import type` rewrites it made.
3. Replace the repo's own `n/no-process-env` block for its env reader with
   `env: [...]`, and its own `expect-expect` block with `assertFunctionNames`.
   Remove any `*.d.ts` entry in `defaultExports` and any `virtual:` override.
4. `npm run check`.

## 1.0.0 (2026-11-11)

The first version. A repo adopting it takes the reformat commit, the configs
and the pins below in one go (the `house-style` skill has the steps).

- **ESLint** (`houseStyle(options)`): `@eslint/js` and `typescript-eslint`
  recommended; `_`-prefixed unused names; the six typed rules through
  `projectService` (`no-floating-promises` with `node:test`'s `describe`, `it`
  and `test` as known-safe calls, `no-misused-promises`, `await-thenable`,
  `switch-exhaustiveness-check` with `considerDefaultExhaustiveForUnions`,
  `no-unnecessary-type-assertion`, `consistent-type-imports`); `react-hooks`
  recommended on `web`; `better-tailwindcss/no-unknown-classes` and
  `no-deprecated-classes` on `web` with `tailwind`, and
  `enforce-consistent-class-order` with `tailwind.order`; `n/no-process-env`
  outside `config.ts`, tests, tool configs (`*.config.*`) and scripts (not the
  `console` globs: a CLI may print, but reads its settings through `config.ts`);
  `@vitest/eslint-plugin` recommended on tests, with `valid-expect`'s
  `maxArgs: 2` and without `no-conditional-expect` (the house asserts inside a
  `catch`); and the house shapes as errors: no `enum`, no
  `any`, no `!` (a warning in tests), `@ts-expect-error` with a description
  only, no `TODO` or `FIXME` comment, no `console` outside scripts and CLIs, and
  no default export outside configs and the `defaultExports` globs.
- **Prettier**: width 120, `trailingComma: "all"`, Prettier's defaults
  otherwise.
- **TypeScript**: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`,
  `isolatedModules`, `noUnusedLocals`, `noFallthroughCasesInSwitch`, `NodeNext`,
  `verbatimModuleSyntax`, `erasableSyntaxOnly`, `target` ES2023 and
  `skipLibCheck`.
- **knip** and **dependency-cruiser** presets.
- **The sync**, `bin/sync.mjs`.
- **The convention checkers**, run by `check:conventions`:
  `bin/check-base-ui.mjs` (the `base-ui` skill's rules 1, 2, 3, 5, 6 and 11 as
  errors, 9 and 10 as warnings; `--version` sets the Base UI pin, 1.9.0 by
  default) and `bin/check-structure.mjs` (the `code-structure` skill's rules 1,
  2, 3 and 6 as errors, 11 as a warning; 5 and 7 are the dependency-cruiser
  preset's). Both take `--warn-only`, print `file:line rule-N severity: message`,
  exit 1 on an error left and 2 when they can't check.
- **The `base-ui` skill's numbers** (2026-11-11, brief 02): the skill has 17
  rules, so a `conventions.json` exception may name base-ui rules 1 to 17
  (14 to 17, like 4, 7, 8, 12 and 13, are review's, recorded rather than
  checked). Rule 9 no longer warns when a trigger's first child is a part of
  its own component, such as `<Select.Value>` in `<Select.Trigger>`: that is
  the component's anatomy, not a wrapped control.
- **`conventions.json`**, read by both checkers from the repo root, `scripts/`
  or `tools/`: the `web`, `server` and `shared` roots, the `ui` folders, the
  one `stylesheet`, and `exceptions`, each with its check, rule, path and a
  required reason. `conventions.schema.json` describes it for editors.
- **Pins**: ESLint 10.9.1, `@eslint/js` 10.0.1, `typescript-eslint` 8.72.2,
  TypeScript 6.0.3, `eslint-plugin-react-hooks` 7.1.1,
  `eslint-plugin-better-tailwindcss` 4.10.0, `eslint-plugin-n` 18.5.0,
  `@vitest/eslint-plugin` 1.6.28, `eslint-plugin-import-x` 4.18.1, Prettier
  3.9.10, knip 6.44.2, dependency-cruiser 18.7.2.
- **Node**: `^22.13.0 || ^24.0.0 || >=26.0.0`, where every pinned tool runs.
- **Folded in after the proof run on Wicket (2026-11-11)**:
  - `.cjs` files get CommonJS globals (`module`, `require`) through a
    `house-style/commonjs-globals` block, so the `.dependency-cruiser.cjs` the
    house prescribes passes `no-undef`. A repo's own block for this is
    redundant.
  - The README and the adoption reference say where scripts go: a folder of
    scripts run by hand goes in the `scripts` option; a CLI inside the app goes
    in `console`, and its environment reads move into `config.ts`.
  - The knip sample: in a repo with npm workspaces the repo's entries go under
    `workspaces: { ".": { entry } }`, and a package folder that isn't a
    workspace goes in `ignore`.
  - The tsconfig example carries the Docker caveat: a Dockerfile stage that
    copies only the repo's `tsconfig.base.json` can't extend the vendored file.
  - `check:fast` is `npm run typecheck && node scripts/check-fast.mjs`, because
    `tsc -b` misses web type errors when the web project sits outside its graph.
  - The reformat's acceptance is the bundle compare (CSS through esbuild's `css`
    loader, JSON compared parsed, every difference listed), not `git diff -w`;
    the expected difference is JSX text split with `{" "}`.
  - A temporary exception's comment says what removes it, never a brief number.
  - `no-circular` and a feature's context type: a route importing a type from
    `app.ts` is a cycle, so the harness lowers `no-circular` to `warn` by name
    until the server brief gives each feature its own options type.
- **Known:** `npm audit` reports moderate advisories for `minimatch` inside
  ESLint and typescript-eslint. Both are development tools only, and npm's one
  offered fix is a downgrade to ESLint 9, so they stay until ESLint 10's own
  dependencies move.
