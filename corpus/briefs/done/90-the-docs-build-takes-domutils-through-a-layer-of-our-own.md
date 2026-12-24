# Brief 90: The docs build takes `domutils` 4.1 through a small layer of our own

**Depends on:** none in this repo. The layer's source and its tests are in the skill library's `corpus-docs-site`
skill, under `references/domutils-compat/`.

**Builder:** Sonnet: a recipe that was run in copies of two docs builds, with a check after each step.

**Before you start:** run `brief-board guide`.

Filed 2026-12-24 from a trial of that day, after the owner's answer: a troublesome package is replaced, or we write a
small one of our own, before it is accepted.

## Context

`package-lock.json` holds `domutils` at 2.8.0 and 3.2.2. `npm audit` names six advisories against every version up to
4.0.2, two of them high. All six are about deeply nested or wide documents: time that grows with the square of the
size, or a call stack that overflows. They are fixed in 4.1.0.

It comes in through Docusaurus 3.10.2: `html-webpack-plugin` over `renderkid`, the blog plugin and the local search
plugin over `cheerio`, and `svgo` over `css-select`. No release of those packages asks for 4.1. A plain override to
`^4.1.2` gives a clean audit and a docs build that fails with `adapter.isTag is not a function`: the 4 line no longer
exports seven names its older callers use.

The layer is a folder package of 29 lines, `domutils-compat`. It exports everything the fixed `domutils` exports and
adds the seven names back. It walks no tree itself. The real package is installed under the name `domutils-upstream`,
so `npm audit` still checks its true name and version.

The trial, in copies of two docs builds of this kind:

| | Before | With the layer |
|---|---|---|
| `npm audit`, with and without dev packages | 33 high | 0 |
| The docs build | exit 0 | exit 0 |
| Built files | 62 and 108 | the same count, every file byte for byte the same |
| `search-index.json` | the same size | byte for byte the same |
| A search in a browser | a hit opens | a hit opens |

## Decisions

All settled. None is open.

- **The folder is `vendor/domutils-compat/`,** beside the `package.json` that owns the lockfile: `package.json`,
  `index.js`, `index.d.ts` and `README.md`, byte for byte as the skill holds them, without its `test/`. The order
  names where they are and gives their checksums.
- **Two steps, in this order, and npm writes the lockfile:**
  1. `"domutils": "^4.1.2"` under `overrides`, then `npm install`, then `npm update domutils`. The lockfile now holds
     one `node_modules/domutils` at 4.1.2 and no nested copy.
  2. `"domutils": "file:./vendor/domutils-compat"` under `dependencies`, and the override becomes
     `"domutils": "$domutils"`. Then `npm install` twice.
- **Never one step, and never a lockfile edited by hand.** Both at once on a lockfile that still holds a nested copy
  writes links to folders that don't exist, and `npm audit` then shows a clean result over a broken lockfile. So the
  proof is `npm ls domutils`, not the audit alone.
- **Every chain is listed first.** `npm ls domutils` before the change says who asks for it. A chain outside the docs
  build (a site's or an app's own build) gets the same comparison of its built files as the docs build.
- **Where a checker of this repo complains about the new folder or the new dependency, it gets one entry:** the folder
  in the ignore list of Prettier or ESLint beside `vendor/house-style/`, `domutils` in knip's `ignoreDependencies`.
  The four files are not edited.
- **Where an image's `npm ci` reads this lockfile, its Dockerfile copies the folder in before that line.** Without the
  folder `npm ci` still exits 0 and leaves a link that leads nowhere.
- **An `audit-accepted` line, an override or a dependency named `domutils` that is there today goes first.**
- **Nothing deploys on its own.** The built files are the same. The next deploy carries the new lockfile.
- **The day it goes:** when `cheerio`, `cheerio-select`, `css-select`, `htmlparser2` and `renderkid` ask for
  `domutils` 4.1 or newer themselves, the dependency, the override and the folder are removed together.

## Files you OWN

- `package.json`, `package-lock.json`, `vendor/domutils-compat/` (new)
- One entry in an ignore list of Prettier, ESLint or knip, only where its check asks for it
- One `COPY` line in a Dockerfile, only where its `npm ci` reads this lockfile
- `corpus/`: a decision with the reason and the day it goes, the log entry, the closeout

## Files you must NOT touch

- The four files' content, every other override, and the code of the apps

## What to do

1. Before any change, from a clean `node_modules`: `npm ci`, both audits with their counts, `npm ls domutils`, the
   docs build, and a list of its built files with their checksums. Keep them in the scratch folder.
2. Search `corpus/` and every `package.json` for `domutils`.
3. Copy the folder in and check the four checksums.
4. Step 1 of the recipe. Read the lockfile: one `node_modules/domutils` at 4.1.2, no nested copy.
5. Step 2. `npm ls domutils` exits 0 with every user on `./vendor/domutils-compat`. A third `npm install` changes
   nothing.
6. After, from a clean `node_modules` again: `npm ci`, both audits, the docs build, the file list against the one from
   step 1, and one search in a browser. Serve the built site with a plain static server: `docusaurus serve` answers
   the search index with a redirect and the box stays on "loading".
7. The repo's checks, and a Dockerfile if one reads this lockfile.

## Acceptance

- Neither audit names `domutils`, and no advisory appears that wasn't there before.
- `npm ls domutils` exits 0 and shows every user on `./vendor/domutils-compat`.
- The docs build exits 0. The list of built files is the same, and every file is the same byte for byte. A file that
  differs is named with its reason, and no page's text differs.
- A search in the built site opens a hit.
- `npm run check` exits 0. Nothing deploys on its own.

## Outcome (2026-12-24)

Built in the commit whose subject ends in "(brief 90)". Both steps went as written, and npm wrote the lockfile.

- **Who asked for `domutils` before:** only the docs site. 3.2.2 under `svgo`, the blog plugin's `cheerio` and the
  search plugin's `cheerio`; 2.8.0 under `renderkid`. No other workspace uses it, so no other build was compared.
- **The lockfile:** added `domutils-upstream` 4.1.2 with `dom-serializer` 3.2.0, `domelementtype` 3.0.0 and
  `domhandler` 6.0.1 under it, and the folder. Removed `renderkid`'s own `domutils` 2.8.0 and `dom-serializer` 1.4.1.
  `node_modules/domutils` is a link. 2,196 entries are unchanged. `entities` 9.0.0 was already there at the top.
- **After step 1's `npm install`** both old copies were still in place; `npm update domutils` moved them. A third
  `npm install` after step 2 changes nothing.
- **The docs build:** exit 0 before and after, 133 files, every one the same byte for byte, `search-index.json` too.
  Both builds started without a cache.
- **The search,** on a plain static server: "allowlist" gives eight hits, and Enter on the second opens the Jukebox page.
- **The root had no `dependencies` block;** it has one now, with this one line.
- **knip** named `domutils` as unused, so it has an entry in `ignoreDependencies` of the root. Prettier and ESLint
  didn't ask for one.
- **The Dockerfile** copies the folder before `npm ci` in `deps` and `proddeps`. Only `deps` installs it.
  `proddeps` leaves the root's own dependencies out, so it installs the same 129 folders with the folder and without
  it, and `prod` needs no line. Seen with the two install commands in a scratch folder, not in an image.

**Checks run:** `npm run check`, `npm run docs`, both audits, `npm ls domutils`, `bash corpus/lint.sh`, all exit 0.
**Checks skipped:** the image build. **Owner steps:** none now. The next `node cli.ts atrium server` from vps-deploy carries
the lockfile and the Dockerfile.
