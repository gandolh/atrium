# Brief 17: The topbar has a user menu, and Settings shows this device's storage

**Depends on:** nothing.

**Builder:** Sonnet.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "For atrium, remove the 36 MB offline · 0% of device storage from topbar. Add an user
dropdown with settings page where you can see that. On the settings page you should see the username, change username
and logout."

What the code does today:

- The readout is `StorageCaption` in [LibraryHeader.tsx](../../../apps/web/src/library/LibraryHeader.tsx), passed as the
  band's `caption` by [LibraryHome.tsx](../../../apps/web/src/library/LibraryHome.tsx). It shows once at least one book
  is saved for offline reading, from `useOfflineDownload()` in
  [use-library.ts](../../../apps/web/src/lib/use-library.ts) (`storage` and `downloaded`).
- A settings page already exists. `/settings` renders
  [AccountSettings.tsx](../../../apps/web/src/auth/AccountSettings.tsx), headed "Account": "Signed in as
  <username>", then the sections Username (with Change username), Password, Ward and Sign out. The only way in is the
  "Account" item at the foot of the profile switcher's menu
  ([ProfileSwitcher.tsx](../../../apps/web/src/profiles/ProfileSwitcher.tsx)).
- [AppHeader.tsx](../../../apps/web/src/components/AppHeader.tsx) draws the raised band at 821 px and up only when the
  page passes `search`, `actions` or `caption`, or in the LaTeX editor's bar chrome. The Jukebox, Account and Profiles
  pages show no band. The phone top bar holds the wordmark, the profile switcher and the theme button.

So the page and the username change exist. What is missing is the user menu in the topbar, the storage readout on the
settings page, and the name "Settings".

## Decisions

All settled. None of them is open.

- **A user button at the right end of the topbar**, on every page that draws the band or the phone top bar through
  `AppHeader` (not the reader, and not the note editor, which has its own header and is not touched here). At 821 px and up it is the last item in the band, after the page's own actions. On a phone it is the last
  item in the top bar, after the theme button. The band now always renders on a shell page, so the button has a home
  on the Jukebox, Settings and Profiles pages too.
- **The button** has the secondary look (`BUTTON` from
  [button-styles.ts](../../../apps/web/src/components/button-styles.ts): outline edge on `paper-raised`, 44 px):
  a person icon and the username at 821 px and up, the icon alone on a phone, with
  `aria-label="Account menu for <username>"`. Controller's call (owner may overrule): it has the 12 px control radius,
  not a round avatar, because the design gate keeps the `full` radius for circular affordances.
- **The menu** (Base UI through [Menu.tsx](../../../apps/web/src/components/ui/Menu.tsx), `modal={false}` like the
  profile switcher): a first line "Signed in as <username>" (not an item), then **Settings** (to `/settings`), then
  **Sign out**. "Sign out" is the word the settings page and the auth gate already use, so the owner's "logout" maps to
  it. It runs the same `useLogout()` the settings page runs. "Sign out of Ward too" stays on the settings page only.
- **One way in.** The profile switcher loses its "Account" item. "Manage profiles" stays there.
- **The storage readout moves to Settings.** `StorageCaption` leaves the band and the library. The settings page gets a
  section **This device**: "3 books saved for offline reading use 36 MB, 0% of the space this browser allows." With
  none saved: "No books saved for offline reading on this device." Where the browser cannot keep books offline
  (`useOfflineDownload().isSupported` is false): "This browser can't keep books offline." The byte formatting reuses one
  helper: `formatBytes` exists in `LibraryHeader.tsx` and in
  [latex-paths.ts](../../../apps/web/src/latex/latex-paths.ts); keep one and import it, don't add a third.
- **The page is called Settings.** The heading "Account" becomes "Settings". The route stays `/settings`, because the
  API's Ward settings path points at it ([index.ts](../../../apps/api/src/plugins/auth/index.ts), `settingsPath`).
  Section order: Username, Password (or Atrium password), Ward, This device, Sign out.
- **Overrides an approved ruling.** `wiki/design-components.md` ("Band and top bar") says the band holds search and
  the page's actions and the phone top bar holds the wordmark, profile and theme button. The owner's ask adds the user
  button to both; update that line in the same commit.

## Files you OWN

- `apps/web/src/components/AppHeader.tsx`, a new `apps/web/src/components/UserMenu.tsx`,
  `apps/web/src/components/ui/icons.tsx` (a person icon)
- `apps/web/src/profiles/ProfileSwitcher.tsx` (the "Account" item only)
- `apps/web/src/library/LibraryHome.tsx` and `apps/web/src/library/LibraryHeader.tsx` (the caption only)
- `apps/web/src/auth/AccountSettings.tsx`
- `corpus/`: the outcome, `log.md`, the band line in `wiki/design-components.md`

## Files you must NOT touch

- The reader, the vendored Ward library (`apps/*/vendor/ward/`), the API, the offline store.

## Steps

1. Before shots: the library home with one book saved offline, and the settings page, at 1280x800 light and 390x844
   dark, into `corpus/verify/<date>-user-menu/`.
2. The user button and menu in `AppHeader`, the band always rendered on shell pages, the profile switcher's item
   removed.
3. The caption out of the library; the This device section and the new heading on the settings page.
4. After shots, the same screens and sizes, plus the menu open at both sizes and the phone top bar at 360x800.
5. Update the band line in `wiki/design-components.md` (the user button at the band's and the top bar's right end).

## Acceptance

- [ ] The library band no longer shows the storage readout; the settings page shows it in This device, with the
      none-saved and unsupported wordings.
- [ ] At 1280 and on a phone the user button opens a menu with "Signed in as <username>", Settings and Sign out;
      Settings opens `/settings`, Sign out returns to the login page.
- [ ] The band shows on the Jukebox, Settings and Profiles pages with the user button at its right end.
- [ ] The profile switcher's menu has no "Account" item.
- [ ] At 360x800 and 390x844 the phone top bar does not overflow or wrap, in light and dark.
- [ ] The design checklist in `wiki/design.md` holds (tokens only, 44 px targets, three themes).
- [ ] `wiki/design-components.md` describes the band and top bar as built.
- [ ] `npm run check` exits 0 and `bash corpus/lint.sh` passes.

## Owner steps

- `node cli.ts atrium deploy` from the vps-deploy checkout.

## Owner decisions

- Asked 2026-12-02 (owner): remove the storage readout from the topbar, add a user dropdown leading to a settings
  page that shows it, with the username, change username and logout. The placement, the "Sign out" wording, the
  square button, the section text and dropping the profile menu's "Account" item are the controller's calls.

## Outcome (2026-12-02)

Built in a9e90ce. `UserMenu.tsx` (person icon, username from 821 px up, menu with Signed in as, Settings, Sign out) is
the last item in `AppHeader`'s band and top bar; the band now renders on every shell page. The profile switcher lost
its Account item. `StorageCaption` is gone; Settings (was Account) has a This device section with the three wordings.
`formatBytes` is the one in `latex/latex-paths.ts`; the library's copy was deleted. It prints KB and MB only, so a
usage past 1 GB would read in MB. `npm run check` passed. Not done: the before and after screenshots and the 360 px
phone top bar check by eye (wordmark, profile switcher, theme button and user button in 360 px is the tight case).

Follow-up 2026-12-02: the shots and the phone check were done afterwards, against dev servers on a scratch storage root
and a scratch account. After shots only; the before shots were skipped because the old tree needs a checkout of the
earlier commit in the main working copy. They are in `corpus/verify/2026-12-02-user-menu/`: the phone top bar at
360x800 and 390x844 in light, sepia and dark, Settings at both sizes (light, sepia, dark), the user menu open at 1280x800
light and 390x844 dark, and the login screen after Sign out. Verdict: the top bar does not overflow or wrap. At 360 the
four controls end at 344 px (16 px margin), the page is 360 px wide, and the bar is 61 px high in every theme; no fix
was needed. A Playwright walk confirmed the menu opens with Signed in as, Settings and Sign out, Settings opens
`/settings` headed "Settings", and Sign out returns to the login screen. The library shot has no book saved offline, so
the This device wording shown is the none-saved one. `formatBytes` in `latex/latex-paths.ts` now prints GB (one
decimal) from 1024 MB, with a unit test in `latex-paths.test.ts` (the web app gets a `test` script on `node:test`); its
other callers, the LaTeX file tree and editor, read sizes the same way.
