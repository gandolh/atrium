# Brief 49: The sign-in words, the sign-in form and the origin check come from Ward 1.3.0

**Depends on:** wzd_auth task 15 (ward-auth 1.3.0).

**Builder:** Sonnet: two vendored copies, the messages module rewritten on the library with its two importers, the sign-in form on its hook and an origin check on the API's writes.

**Before you start:** run `brief-board guide`.

Filed 2026-12-21 by my-personal-skills' third look at shared code.

## Context

Ward's library 1.3.0 (wzd_auth task 15; its `CHANGELOG.md` entry is the contract) adds three things that the
apps each copied around it:

- `authMessages(appName)` in `ward-auth-react.js`: the sign-in words every app now shares, with the app's name in
  them. It returns `waitText`, `loginMessage`, `wardSignInMessage`, `sessionReasonMessage` and `accountMessage`. The
  owner chose one set for every app on 2026-12-21.
- `useSignInForm({ pending, login, onSignedIn })` in `ward-auth-react.js`: the sign-in form's state and its submit
  (the name trimmed, the first empty field focused and marked, the password cleared and focused after a refusal).
  It renders nothing.
- `sameOrigin(request, publicOrigin)` in `ward-auth.js`: the origin check behind Ward's own routes.

Moving from 1.1.0 also brings 1.2.0. A sign-in cancelled at Ward now comes back as `cancelled` rather than as
`access_denied`, and the shared words say "Sign-in cancelled." for it.

Atrium's side, as of 2026-12-21:

- `apps/api/vendor/ward/` and `apps/web/vendor/ward/` hold ward-auth 1.1.0.
- `apps/web/src/auth/messages.ts` (46 lines) keeps one table for every code and exports `authMessage`, `currentPasswordMessage` and `sessionReasonMessage`. `auth/LoginPage.tsx` and `auth/AccountSettings.tsx` import them. Its sentences have drifted from the shared set.
- `auth/LoginPage.tsx` has a submit of its own (it clears the password after a sign-in).

## Decisions

All settled. None is open.

- **The copies:** from the wzd_auth checkout, `npm run vendor -- <this repo>/apps/api/vendor/ward`, then the
  same for `apps/web/vendor/ward`. Never edit them; a newer version is vendored over them.
- **`apps/web/src/auth/messages.ts`** becomes `export const { loginMessage, wardSignInMessage, sessionReasonMessage,
  accountMessage } = authMessages("Atrium");`. `authMessage` and `currentPasswordMessage` go.
- **`auth/LoginPage.tsx`** picks the function by where the error came from: the sign-in's `error` takes
  `loginMessage`, `ward.error` takes `wardSignInMessage`, a signed-out reason takes `sessionReasonMessage`, and the
  session's `error` (Atrium can't be reached) takes `loginMessage`. The order of the `??` chain stays.
- **`auth/AccountSettings.tsx`** shows every error through `accountMessage`, both where it called `authMessage` and
  where it called `currentPasswordMessage`. `accountMessage` already says "That isn't your current password." for
  `invalid_credentials`.
- **The words users read** change to the shared set (wzd_auth task 15's table). The operator wording goes, the
  app's name stays in them, and `cancelled` gets "Sign-in cancelled.".
- **The sign-in page moves to the shared form** (owner, 2026-12-21). `auth/LoginPage.tsx` takes its state from
  `useSignInForm({ pending, login: (name, password) => { ward.reset(); return login(name, password); }, onSignedIn:
  () => void checkStatus() })`, which replaces its `username` and `password` state and its `submit`. A refused password
  is now cleared and focused; on success the page leaves as before.
  The two hints for an empty field are new here: "Enter your username." and "Enter your password." under their
  fields, in the style the page uses for a field's error, with `aria-invalid` on the field and the hint tied to it
  by `aria-describedby`. Typing in the marked field clears its hint (the hook does that).
- **The origin check (owner, 2026-12-21):** `apps/api/src/plugins/auth/index.ts` adds an `onRequest` hook after
  `wardAuth`, as the other Ward apps do: a request whose method isn't GET, HEAD or OPTIONS, on a route outside
  `AUTH_ROUTE_PREFIX` (Ward guards its own), is refused when `!sameOrigin(request, PUBLIC_ORIGIN)`, with `sameOrigin`
  imported from `../../../vendor/ward/ward-auth.js`. The refusal is a 403 in the shape the API's other refusals use
  (`src/plugins/errors.ts`), saying "Atrium only accepts changes from its own pages.", and it is logged at `warn` with
  the method and URL. A caller that sends neither `Origin` nor `Sec-Fetch-Site` (the bot, scripts) passes.
- **Tests:** a test that asserts a sentence that changed gets the new sentence, and nothing else in it changes. Every
  other test, e2e included, passes unchanged. `npm run check` runs no e2e, so grep `e2e/` for each sentence that
  changed as well.
- **Nothing else changes:** routes, payloads, the rest of the markup, styles and every word outside the sign-in and
  account messages, the two hints and the refusal.

## Files you OWN

- `apps/api/vendor/ward/` and `apps/web/vendor/ward/` (generated)
- `apps/web/src/auth/messages.ts`, `apps/web/src/auth/LoginPage.tsx`, `apps/web/src/auth/AccountSettings.tsx` (the
  message calls only), `apps/api/src/plugins/auth/index.ts` (the hook)
- a test beside the auth plugin's: a POST with `Origin: https://example.net` is refused with 403, one from
  `PUBLIC_ORIGIN` and one with neither header pass the check; and a sign-in page test for the empty field and the refusal
- test files, only for a sentence that changed
- `corpus/wiki/` lines that name the Ward version or where the sign-in words live, `corpus/log.md`

## Files you must NOT touch

- the API's routes, the vendored copies by hand, other components, other repos

## Steps

1. Vendor ward-auth 1.3.0 into both folders.
2. Rewrite the messages module, the calls in its two importers, the sign-in page, then add the origin check, as decided.
3. Update only the test sentences that changed; `npm run check`; then the build.

## Acceptance

- [ ] `npm run check` exits 0, and `git diff --stat` lists no test file other than those asserting a changed sentence.
- [ ] `apps/api/vendor/ward/README.md` and `apps/web/vendor/ward/README.md` name ward-auth 1.3.0.
- [ ] `grep -rnw -e authMessage -e currentPasswordMessage apps/web/src` finds nothing.
- [ ] `grep -n "sameOrigin" apps/api/src/plugins/auth/index.ts` finds the import and its use.
- [ ] The web build and the API build exit 0.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium all` from the vps-deploy checkout: the server's copy and the web client both change.

## Owner decisions

- 2026-12-21, owner: one set of sign-in words for every app, with the app's name in them; a sign-in cancelled
  at Ward reads "Sign-in cancelled.". The form hook and the origin check are task 15's technical calls.

## Outcome (2026-12-22)

Built in 9027c3c (ward-auth 1.3.0 in both `vendor/ward/` folders) and fc70b7b (the words, the form, the origin check).

- **Differs from the text above:** the sign-in form gained `noValidate`. Both inputs are `required`, so the browser
  blocked an empty submit before the hook ran and the two hints could not appear.
- **The sign-in page test** is `apps/web/e2e/sign-in.spec.ts`, not a `node:test` file: the web tests have no DOM, and
  the page reads `import.meta.env` when it loads. It stubs the API, so it needs the web dev server only.
  `npm run check` does not run it.
- **The origin test** is `apps/api/test/write-origin.test.ts`. It failed with the check turned off. No existing test
  changed, and no test asserted an old sentence.
- **Checks:** `npm run check` exit 0 with typeset 647, API 219 (216 before), web 18; the web and API builds; the
  sign-in spec 2 of 2; `bash corpus/lint.sh`.
- **Not run:** the image build and health check, and the other e2e specs.

**Owner steps:** `node cli.ts atrium all` from the vps-deploy checkout.
