# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

Veloklock (formerly ETA Calculator): mobile-first web app for calculating cycling ETA. The user enters speed and remaining distance, optionally ascent and a planned stop; the app shows arrival time, a 7-row comparison table at ±0.3 km/h steps, and a shareable text summary. Two files in `web/`: `index.html` (HTML, CSS, JS) and `sw.js` (service worker for offline use).

## Development

No build step, no dependencies, no package manager. Open `web/index.html` directly in a browser (`file://` works) or serve with any static host. There are no tests, no lint commands, and no compile step.

**CI pipeline (on push to `main`):** checks out the full git history (`fetch-depth: 0`), replaces `<!-- FOOTER -->` with the standard footer including the version `v1.{commit-count} ({short-hash})`, minifies `web/index.html` with `html-minifier-terser` (~27% size reduction, version pinned), then deploys `web/` via FTPS using `curl`. A new file in `web/` must be added to the upload list in `.github/workflows/deploy.yml`. Nothing is ever deleted on the server. The run then checks that `https://eta.amh.me/` shows the new version and fails otherwise.

**Deployment detail:** `curl --ssl-reqd --disable-epsv` uploads each file directly to the FTP server. `--ssl-reqd` requires FTPS (no plain-FTP fallback). `--disable-epsv` forces PASV mode instead of EPSV — required because kasserver drops IPv6 data connections. No third-party action is needed; `curl` is pre-installed on all GitHub Actions runners.

**Layout:** the standard from formspiel/helper (`project-layout`), reduced to what a static site needs. The domain points at `web/`; the FTP account starts one level above. `web/.htaccess` sets the security headers and `Cache-Control: no-cache`; HTTPS is forced in KAS. The workflow is the project's own because this repository is public and cannot call the shared one in the private helper repository.

**Note on `fetch-depth: 0`:** required so `git rev-list --count HEAD` returns the real commit count. Without it, `actions/checkout` does a shallow clone and the counter is always `1`. For large repos where full history is too slow, use `${{ github.run_number }}` instead — it is a sequential counter maintained by GitHub and works with a shallow clone.

## Rules (formspiel/helper project-layout)

- Everything in code is in English, also when the conversation or concept is in German: file
  and folder names, database tables and columns, variables, functions, CSS classes, API routes,
  comments, commit messages. Texts the user sees stay in the language of the project.
- Before working with real data (analysis, import, plausibility, UI tests), ask how to get
  access to it, e.g. an export. Do not silently continue with assumptions or test data. If an
  assumption is unavoidable, state it and check it as soon as the data is available.

## Hard constraints

- **No framework.** Vanilla JS (ES5-compatible), plain HTML, plain CSS only.
- **No network requests.** Must work fully offline.
- **Minimal code.** Only add what is necessary. Prefer simple over clever.
- **WCAG 2.2 AA.** Maintain `aria-*`, `role="region"`, `scope` on `<th>`, focus-visible outlines, and `.sr-only` text on every change.
- **No `localStorage`, cookies, or server.** Zero data persistence by design — **exception:** user-modified settings (climbing penalty) are saved to `localStorage` under the key `eta_penalty`, the swipe input switch under `eta_swipe`. Ride data (speed, distance, ascent) is never persisted.

## Architecture

Two files in `web/`: `index.html` (~750 lines, CSS custom properties → HTML structure → vanilla JS) and `sw.js` (service worker). No module system, no bundler.

### Key tech decisions

**`type="text"` inputs, not `type="number"`** — `type="number"` silently strips commas before JS fires, breaking German decimal input (e.g. `23,5`). All inputs use `type="text" inputmode="decimal"`. `parseVal()` does `.replace(',', '.')` before `parseFloat`.

**Floating card labels** — All sections use `.card` + `.card-label` (absolutely positioned, background matches surface) to mimic `<fieldset>` + `<legend>`. The table card must **not** have `overflow:hidden` or the label gets clipped.

**i18n via `S` object** — All strings live in `S.en` and `S.de`. `applyLang()` iterates `[data-i18n]` elements, sets `textContent` for plain strings and `innerHTML` for strings with markup. `summary` keys are functions, not strings.

**Ascent penalty** — Optional "Ascent to go" input (meters). Adds a fixed time penalty: `extraHours = (asc_m / 100) * penaltyMin / 60`. Default penalty is 9 min per 100 m. The same `extraHours` is added to every row in the comparison table (penalty is speed-independent). The penalty value is configurable in the Settings card and persisted to `localStorage`. Speed input is the rider's moving average (Wahoo-style auto-pause), so stops are already excluded — no stop adjustment needed.

**Share/Copy buttons** — Share uses `navigator.share({ text: … })` (mobile). Copy (`#copy-btn`) is shown on desktop when `navigator.share` is unavailable but `navigator.clipboard.writeText` is available. Both are i18n-aware.

**Text size (iOS Dynamic Type)** — on iOS/iPadOS `html { font: -apple-system-body }` takes the text size from the system; `-webkit-touch-callout` in the `@supports` keeps it away from Safari on the Mac, where that font is a fixed 13px. Other browsers start from their own font size (`100%`). Everything is in `rem`. When space gets tight, `@container` queries on `main` stack the fields and turn each table row into a small grid; `rem` there follows the real text size, in media queries it does not. Test with root sizes from 14 to 53px (largest iOS size) at 320 and 393px width, in German (longer words).

**Swipe input (test)** — optional, off by default, switched on in Settings, saved in `localStorage` as `eta_swipe`. The same `<input>` elements become read-only spinbuttons (`setSwipe()`), so values stay when switching. Ranges and sensitivity: `SWIPE`.

**Dark mode** — Entirely CSS via `@media (prefers-color-scheme: dark)`. No JS.

**Safe area** — `env(safe-area-inset-*)` on `body` padding for iOS notch/home bar.

**Language detection** — `var lang` is initialised from `navigator.language` on startup: `startsWith('de')` → `'de'`, anything else → `'en'`. User can override with the button. `applyLang()` also sets `document.documentElement.lang` so screen readers and the browser use the correct language.

**Desktop layout** — `header, main { max-width: 36rem; margin-inline: auto; }` centres the single-column layout on wide viewports without a wrapper element.

**Service worker (`sw.js`)** — network-first strategy: tries the network on every request, shows the offline copy if there is no answer within 2 s (poor signal; the download continues for the next start), updates the cache on success (never with an error page), falls back to cache when offline. Cache name `eta-v1`; change to `eta-v2` etc. to force a full cache bust if needed. Does not register on `file://` URLs, so local development is unaffected.

### Key CSS classes

| Class | Purpose |
|---|---|
| `.card` | Bordered rounded container with `position: relative` for floating label |
| `.card-label` | Floating label above card border |
| `.field` | Flex row: label + input + unit |
| `.unit` | Fixed-width (`2.75rem`) unit label so inputs align |
| `.empty` / `.empty-text` | Placeholder state; `.empty-text` is italic, emoji is excluded |
| `.use-btn` | Ghost button in table rows to adopt that row's speed |
| `.btn-primary` | Filled accent button (Share) |
| `.sr-only` | Visually hidden, screen-reader accessible |

### Key JS functions

| Function | Purpose |
|---|---|
| `applyLang()` | Sets `document.documentElement.lang`, updates all `[data-i18n]` elements and aria-labels |
| `update()` | Main recalculation: reads inputs, updates ETA, table, summary |
| `setSummary(spd, km, asc, stop, arr)` | Writes summary text, shows share/copy buttons |
| `cell(labelKey, text)` | Table cell with the column label for the stacked layout |
| `setSwipe(on)` | Switches the four inputs between typing and swiping |
| `initSwipe(el)`, `setSwipeVal(el, v)` | Pointer and key handling, limits and steps from `SWIPE` |
| `dur(hours)` | Formats decimal hours as `1h 23m` or `45 min` |
| `parseVal(el)` | `parseFloat` with comma→period normalisation |
| `tick()` | Updates clock every second |
| `penaltyMin` | Module-level var; default 9, loaded from `localStorage` on init |

## Open todos

- **Font scaling / Dynamic Type** — check on a real iPhone, in Safari and from the home screen, at the largest text size.
- **Swipe input** — decide after testing on the road: keep, make default or remove (issue 13).
- **App icon, `scope` and `description` in the manifest** (issue 26).
