# Spine.moda — Operator README

Live app: https://spine.moda — “Your brain system for AI agents.”

The site is currently a single-page HTML app (~4,800 lines of inline CSS/JS) with two themes (`waves` 3D agent slider, `spine` annotated spine) and five agents.

New session or planning a quick feature? Start with [spine.md](spine.md) for the handoff guide, feature/API map, flag contract, and implementation checklist. Syncing between devices? See [spine.md §5](spine.md#5-syncing-this-repo-between-devices--sessions).

## Current features

- **Spine** — activity feed now rendered from the shared `/api/activity` ledger (was hardcoded demo text).
- **Booking** — booking slots come from `/api/bookings`; QC reviews a real pending booking.
- **My Brand** — QUIZ / APP / CREATOR tabs, app preview, drag-and-drop landing builder, publish to `/api/apps`, client dashboard link scoped to the active workspace. Files & Themes modal lists published app files for the active workspace (falls back gracefully when app API is unavailable).
- **Market** — campaign generator saves drafts via `/api/campaigns/drafts`; Instagram/Meta posting remains operator-token gated.
- **Payments** — chart + invoice list rendered from `/api/invoices`, with a MARK PAID action; Meta campaign setup token stays session-only.
- **Workspace switcher** — header picker sets one active client for all five agents; persisted server-side in `data.json` and mirrored in `localStorage`.
- **Waves slider** — pagination dots are exposed as a labelled group with `aria-current` and a polite live status; changing slides no longer drops keyboard focus.
- **Modals** — files, My Brand, QC and account dialogs share a focus manager: focus enters the dialog, Tab/Shift+Tab stay inside, Escape/backdrop/close buttons close only the active dialog, and focus returns to the trigger. My Brand's edit-button cleanup is preserved.
- **Members** — Free stays at 2 brands / 2 client workspaces / 50 cross-agent events. The account panel has a local-only **Pro** upgrade preview (10 brands, 10 workspaces, priority publishing + Instagram scheduling, 200-event history); no billing or payment collection.
- **Merge flags / plugins** — units are registered in `plugins/` and persisted to R2 at `spine/features/config.json`; URL `?features=id=0`, `SPINE_FEATURE_<ID>=0`, and local `features.json` still work as overrides/fallback. The account panel only exposes switches for plugins that need user input (`filesModal`, `proTier`); automatic plugins (`sliderA11y`, `modalA11y`) are listed grayed out as always on, and `mailScraper` loads in the background without a panel row. Static deploys must include `plugins/config.js` or the browser registry treats all plugins as disabled. See `SPINE_REPORT.md` for unit-by-unit merge notes.
- **Biovicta mail scraper (free)** — scans `Lucian.virtic@gmail.com` for senders at `@biovicta.ro`, builds a product line from product-ad emails that contain HTML, and saves selected ad HTML **verbatim** as reusable product templates. No Pro gate and no user switch in the account panel; it loads in the background for the agent-driven Biovicta scrape. Reads a seeded inbox locally, or an exported mbox via `SPINE_MAIL_MBOX_PATH`.
- **Server APIs in use** — live: `/api/apps`, `/api/templates`, `/api/members`, `/api/instagram`; local prototype: `/api/workspaces`, `/api/bookings`, `/api/invoices`, `/api/campaigns/drafts`, `/api/activity`, plus demo-only `POST /api/members?action=upgrade`. Feature switches are writable via `PUT /api/features/<id>` or the `POST /api/feature` alias.

## Implemented enhancements

1. **Shared client workspace switcher** — `GET/POST /api/workspaces`, header picker, workspace-scoped reads/writes for every agent, and dashboard URL updates.
2. **Real Booking → QC → Payments → Market handoff** — booking creation → QC checklist from real booking state → approval creates an idempotent invoice → Payments chart/list refresh → Market draft linked to the published app → Spine event feed.
3. **On/off plugin registry** — `sliderA11y`, `modalA11y`, `filesModal`, `proTier` and `mailScraper` now live in `plugins/*.js` and register hooks with `plugins/registry.js`. The local server serves those files, injects `window.SPINE_FEATURE_CONFIG` from `/plugins/config.js`, and exposes `GET/PUT /api/features` plus `POST /api/feature` for POST-only clients. Operators can flip user-input switches in the account panel (or call the API); automatic plugins load by default. The server writes `spine/features/config.json` in the Cloudflare R2 bucket `spine` (30-second cache, local `features.json` fallback). Existing env flags and `?features=` overrides still win, so staged merges and rollbacks need no source edits.

### Run locally

```bash
npm start                 # or: SPINE_PORT=8787 node server.mjs
# open http://localhost:8787
```

`server.mjs` serves `index.html`, persists state in `data.json`, and proxies all other paths (`/api/apps`, templates, static assets) to `https://spine.moda`. A local `/api/members?action=me` returns a demo operator so the auth gate can be exercised without the live account system. This prototype does **not** modify the live site.

### Cloudflare backend (production)

- **Source:** `worker/index.mjs` is the module Worker implementing all client APIs. `worker/wrangler.toml` declares the R2 binding (`SPINE` → bucket `spine`).
- **Runtime:** deployed with Cloudflare Pages advanced mode as project `spine-api` (`https://spine-api.pages.dev`). `pages/_worker.js` is the generated deploy copy, with `env.ASSETS.fetch(request)` as the static fallback. A plain Worker script (`spine-backend`) was also uploaded to the account, but this account has no Cloudflare zone route / workers.dev route exposed to the token, so the Pages URL is the reachable backend origin.
- **Routing:** `vercel.json` rewrites `/api/:path*` and `/customers/:path*` on `spine.moda` to `https://spine-api.pages.dev`, so the Vercel-hosted UI keeps a same-origin API and published app URLs. Production deployment: `dpl_E2fGXPqMuiVFoujJkKVb6DCffVZX`.
- **Storage:** mutable state lives in R2 object `spine/state.json`; feature config remains `spine/features/config.json`. All five flags are enabled. Published app HTML/Markdown is stored under `customers/<file>` and served by `/customers/<file>`. `ADMIN_TOKEN` is a Pages secret used by `/api/instagram`.
- **APIs implemented:** `/api/features`, `/api/workspaces`, `/api/members`, `/api/apps`, `/api/templates`, `/api/bookings`, `/api/invoices`, `/api/campaigns/drafts`, `/api/activity`, `/api/mail/*`, `/api/instagram`, plus `/customers/dashboard.html` and published file serving.
- **Caveats:** state is a single R2 object with read-modify-write (fine for this prototype, not high-concurrency); operator auth for `PUT /api/features` and `POST /api/feature` is not enforced; the exposed Cloudflare/Vercel/Telegram/Resend tokens from chat still need rotation and scoped replacements.

See the task prompts below for the daily improvement mandates.

## Daily operator tasks

| Task | Daily time (UTC) | Focus | README section to update |
| --- | --- | --- | --- |
| `spine-security-daily` | 09:00 | Security review and safe fixes | [Security log](#security-log) |
| `spine-design-utility-daily` | 18:00 | Design, accessibility, utility improvements, and Pro membership tier | [Design & utility log](#design--utility-log) |

Both tasks operate from `/root/workspace/spine`. If the server source is not checked out locally, they should record findings and propose patches here rather than touching the live site.

## Security log

- **2026-11-26 — Escaping hardening + local CSRF/response headers.** Files touched: `index.html`, `server.mjs`, `package.json`, `test/security.test.mjs` (new). Risk: API-supplied file/brand values could break out of double-quoted `innerHTML` attributes (`escCard`/`escapeHtml` only encoded `&<>`), and the local dev API accepted state-changing requests from any `Origin`. Fix: both escapers now also encode `"` and `'`; the app-preview iframe, editor filename and dashboard-link attributes use the escaped helpers; the local server rejects cross-origin mutations with `403 csrf_rejected` (requests without an `Origin`, e.g. curl, still work) and adds `nosniff`, `no-referrer` and `SAMEORIGIN` headers to local responses. Verification: `npm test` — 3 security checks passing (escaper behavior, template regression guards, live local-server CSRF/header checks; 10/10 overall); inline JS passes `node --check`. Current features unchanged. Top remaining risks: `/api/apps` filename/path validation and rate limiting still depend on spine.moda; local workspace switching is not bound to member auth.

## Design & utility log

### 2026-11-29 — Account plugin panel shows only user-input switches

- **Files touched:** `plugins/registry.js`, `plugins/slider-a11y.js`, `plugins/modal-a11y.js`, `plugins/files-modal.js`, `plugins/pro-tier.js`, `plugins/mail-scraper.js`, `index.html`, `dist/index.html`, `dist/plugins/*`, `test/design-utility.test.mjs`, `README.md`, `spine.md`, `SPINE_REPORT.md`.
- **Change:** the account panel no longer lists every registered plugin as an equal switch. Plugins now declare `needsInput`; only those (`filesModal`, `proTier`) get working checkboxes under **On/off**. Automatic plugins (`sliderA11y`, `modalA11y`) are rendered disabled and grayed out under **Always on** with an “always on” label, and they still load normally. `mailScraper` is marked `hidden` so it keeps running for Biovicta product-line scraping but no longer appears as an account switch. The panel hides itself when no visible plugins are registered.
- **Verify:** `npm test` — 19/19 passing, including a new check that the panel renders the On/off and Always on groups, keeps `mailScraper` out of the list, and disables the always-on checkboxes. Plugin files and inline JS pass `node --check`.
- **Rollback:** remove the `needsInput`/`hidden` flags from the plugin definitions to restore the previous flat list; the registry still supports plugins without those flags.

### 2026-11-29 — POST /api/feature toggle alias

- **Files touched:** `server.mjs`, `worker/index.mjs`, `pages/_worker.js`, `test/feature-api.test.mjs` (new), `README.md`.
- **Change:** added `POST /api/feature` as a toggle alias for `PUT /api/features/<id>`, so clients restricted to POST mutations can flip plugin switches. It accepts `{ id, enabled }` or `{ feature, enabled }`, a path id (`/api/feature/<id>`), or query parameters; it keeps the same 200 `{ ok, id, enabled, source }` response, 404 `unknown_feature`, 400 `invalid_enabled`, and the existing CSRF guard. `POST /api/features` and `POST /api/features/<id>` work as aliases too. The browser UI still uses PUT; no plugin or config format changed.
- **Verify:** `npm test` — 18/18 passing, including three new POST-alias checks (toggle + GET reflection + PUT regression, body/path/query id forms, validation and cross-origin rejection). `node --check` passes for the local server and both worker copies.

### 2026-11-28 — On/off plugin registry for merge units

- **Files touched:** new `plugins/registry.js`, `plugins/slider-a11y.js`, `plugins/modal-a11y.js`, `plugins/files-modal.js`, `plugins/pro-tier.js`, `plugins/mail-scraper.js`, `plugins/feature-config.mjs`, `features.json`; `index.html`, `server.mjs`, all three `test/*.test.mjs`.
- **Change:** the five switchable units moved out of the inline app into registered plugins with named hooks (`sliderMeta`, `modalOpen/Close/Keydown`, `openFilesModal`, `authModal`, `memberUI`, `upgradeClick`, `mailInit`). `index.html` keeps thin hook calls and a legacy fallback when a plugin is off. The local server serves `/plugins/*.js`, generates `/plugins/config.js` from R2/local config, and gates `/api/members?action=upgrade` and `/api/mail/*` with the same registry.
- **Enable:** account panel → On/off switches for user-input plugins, `PUT /api/features/<id> {"enabled":true|false}`, or `POST /api/feature {"id":"<id>","enabled":true|false}` (also accepts `{"feature":"<id>",...}`, `/api/feature/<id>`, or query parameters). Automatic plugins are shown grayed out as always on; `mailScraper` is loaded but hidden from the panel. Config lives at R2 `spine/features/config.json`; local `features.json` is the fallback. `?features=id=0` and `SPINE_FEATURE_<ID>=0` still disable a unit without changing stored config.
- **Verify:** `npm test` — 15/15 passing (plugin hooks, focus-stable slider dots, modal trap/restore, workspace files modal, Pro API, toggle API, scraper and security checks). Live check: `/api/features` reports `source: r2` after the first toggle; `/plugins/config.js` reflects the change.
- **Rollback:** flip a switch off (no source edit), or remove the `<script src="/plugins/...">` tags to restore inline-only behavior. The legacy branches in `index.html` cover slider/modal/mail/files/pro-off states.
- **Remaining risk:** the account panel currently has no real member authorization for plugin writes — upstream must gate `PUT /api/features` and `POST /api/feature` behind admin auth. The Cloudflare token in `local.txt` is broad; use a scoped R2 token in production and rotate any token shared in chat.

### 2026-11-28 — Workspace-aware My Brand Files & Themes modal

- **Files touched:** `index.html` (Files & Themes modal markup now has workspace/file/theme hooks; `openFilesModal()` fetches `/api/apps?list=1&customer=...` for the active workspace and renders real published app files with graceful fallback), `test/design-utility.test.mjs` (1 new check for non-hardcoded modal content and workspace-aware rendering), `README.md` (this log and Current features).
- **Improvement:** the My Brand Files & Themes modal previously showed four hardcoded demo filenames and a fixed theme regardless of the active client. It now labels the active workspace, lists published app files from the existing app-list API (newest first, with file/theme/date metadata and an open link), shows the current/applied template name, and falls back to a clear empty/offline message when no files or API data are available. Existing `waves`/`spine` themes, modal focus management, agent panels, and API contracts are unchanged.
- **Pro tier decision (recorded, no billing change):** **Pro — $19/month** (local demo flag only; no billing, payment collection, or live-site changes). Rationale: Free stays at 2 brands / 2 client workspaces / 50 cross-agent events for solo operators. Pro unlocks 10 brands, 10 client workspaces, priority publishing + Instagram scheduling, and 200-event cross-agent history so agencies can review the full Booking → QC → Payments → Market → Spine handoff. `$19/month` is below a typical client seat while covering extra publishing capacity. The existing account-panel "Enable Pro (demo)" path remains the only upgrade flow; free defaults are untouched.
- **Verification:** `npm test` — 14/14 passing, including the new files-modal check (hardcoded demo names removed, workspace label populated, app API queried by active workspace slug, rendered file links, and modal opened via shared focus helper). Inline behavior is covered by the DOM-stubbed test; no browser screenshot was captured in this environment.
- **Merge/rollback:** Revert this commit/unit to restore the static demo files modal. No feature flag added; change is isolated to modal markup and `openFilesModal()`.
- **Top remaining opportunity:** The Booking → QC → Payments → Market handoff is still linked by activity events only; a persisted handoff record tying booking, invoice, and draft together would make cross-agent state auditable and recoverable. Secondary: Booking week-slot availability is API-backed but the UI still presents a simple hour grid — surfacing real date/context and conflict reasons would reduce booking mistakes.

### 2026-11-27 — Shared modal focus management

- **Files touched:** `index.html` (four dialog panels get `tabindex="-1"`; shared `spineOpenModal`/`spineCloseModal` plus key/click handlers; all four open/close paths rewired; `modalA11y` flag), `test/design-utility.test.mjs` (3 new checks), `README.md` (this log and Current features). No server, API, theme or `data.json` changes.
- **Improvement:** `filesModal`, `brandModal`, `qcModal` and `authModal` previously opened without moving focus, had no Tab containment, and used separate click/Escape listeners that could close the wrong dialog. They now share a helper that records the trigger, focuses the dialog (the account dialog targets the email field, or Cancel in account view), traps Tab/Shift+Tab inside the most recently opened dialog, closes on Escape/backdrop/`[data-close]`, and returns focus to the trigger. My Brand's edit-button cleanup is preserved. Existing `waves`/`spine` themes, agent panels and API response fields are unchanged.
- **Pro tier decision (kept from 2026-11-26):** **Pro — $19/month**, local demo flag only — no billing, payment collection or live-site changes. Rationale: Free stays at 2 brands / 2 client workspaces / 50 cross-agent events for solo operators, while agencies gain real value from 10 brands, 10 client workspaces, priority publishing + Instagram scheduling and a 200-event cross-agent history that makes the Booking → QC → Payments → Market → Spine handoff reviewable. `$19` stays below a single client seat while funding extra publishing capacity. The upgrade path remains the account-panel "Enable Pro (demo)" button → `POST /api/members?action=upgrade`; free defaults are untouched.
- **Verification:** `npm test` — 13/13 passing, including 3 new modal checks (source wiring, focus entry/trap/restore, Escape on the topmost dialog and flag-off legacy behavior). Extracted inline JS passes `node --check`. No visual regression run was available, so the change is CSS-neutral apart from `tabindex="-1"` on existing dialog panels.
- **Merge flags:** `?features=sliderA11y=0,proTier=0,modalA11y=0` (client). With `modalA11y=0`, open/close and Escape still work but focus is not moved, trapped or restored; `SPINE_FEATURE_PRO_TIER=0` (server) still disables Pro.
- **Top remaining opportunity:** My Brand's files list is still hardcoded and Booking's week slots are local demo data — both could be backed by real APIs. The Booking → QC → Payments → Market handoff is still linked only by activity events rather than a persisted record tying booking, invoice and draft together; a shared client-workspace handoff record would be the next useful unit. Mobile layout and colour contrast were reviewed at source level only.

### 2026-11-26 — Waves slider keyboard access + local Pro upgrade path

- **Files touched:** `index.html` (slider markup and `updateSliderMeta()`, account panel + Pro preview), `server.mjs` (`memberLimits()`, demo upgrade action, activity-history limit), `test/design-utility.test.mjs` (new), `README.md` (this log and Current features).
- **Improvement:** the waves agent dots were inside `aria-hidden="true"` and were re-created on every layout pass, so screen readers could not reach them and keyboard focus was lost after activation. They are now a labelled `role="group"`, announce the active agent via a polite live region, carry `aria-current`, and are built once so focus survives navigation. Existing `waves`/`spine` themes, agent panels and API response fields are unchanged (the new limits fields are additive).
- **Pro tier decision:** **Pro — $19/month** (prototype flag only; no billing, payment collection or live-site changes). Rationale: the free tier's 2-brand / 2-workspace cap fits solo operators, while agencies running repeated client handoffs gain real value from 10 brands and 10 client workspaces; priority publishing plus Instagram scheduling and a 200-event cross-agent history make the Booking → QC → Payments → Market → Spine chain reviewable instead of ephemeral. `$19` stays below a single client seat while funding the extra publishing capacity.
- **Upgrade path:** account panel shows Free limits and an "Enable Pro (demo)" button that posts `action=upgrade` to the local server; `maxBrands`, `maxWorkspaces`, publishing/scheduling flags and `/api/activity` history immediately reflect Pro, and the header shows a Pro badge. Free defaults remain 2 / 2 / 50 and `data.json` is untouched by the test run.
- **Verification:** `npm test` — 4 design/utility checks passing (a11y markup, focus-stable dots via a DOM stub, flag-off legacy rendering, and live local-server Free → Pro API checks; 10/10 overall). Inline JS and `server.mjs` pass `node --check`. `SPINE_FEATURE_PRO_TIER=0` returns Free limits and `feature_disabled` on upgrade. Browser capture was unavailable in this environment, so visual rendering was not re-checked.
- **Merge flags:** `?features=sliderA11y=0,proTier=0` (client) and `SPINE_FEATURE_PRO_TIER=0` (server) disable this unit without source edits; see `SPINE_REPORT.md`.
- **Top remaining opportunity:** modal focus management — `filesModal`, `brandModal`, `qcModal` and `authModal` still open without moving focus into the dialog, have no Tab trap, and do not restore focus to the trigger on close; a shared open/close helper would fix all four. Secondary: hardcoded Booking week slots and the My Brand files list could be backed by real APIs, and the Booking → QC → Payments → Market handoff is only linked by activity events (no persisted handoff record linking booking, invoice and draft).

### 2026-11-26 — Free Biovicta mail scraper (manual addition)

- **Files touched:** `server.mjs` (scraper + mail APIs), `index.html` (Market import panel), `data.json` (`mailInbox`, `mailProductLine`, `mailTemplates`), `test/mail-scraper.test.mjs` (new), `README.md`, `SPINE_REPORT.md`.
- **What it does:** scans mailbox `Lucian.virtic@gmail.com`, accepts only senders ending `@biovicta.ro`, keeps subjects related to Biovicta product ads, and requires an HTML template in the message. Results become a product line; choosing a product saves its email HTML **as-is** (no rewriting or sanitising on storage) as a free product template.
- **Sources:** seeded local inbox by default; set `SPINE_MAIL_MBOX_PATH` to scrape a real exported mbox. No credentials are hardcoded and no live mailbox or live site is contacted.
- **APIs:** `POST /api/mail/scrape`, `GET /api/mail/products`, `GET/POST /api/mail/templates`, `GET /api/mail/templates/:id/html` (raw HTML response). All are free for every spine.moda user — no Pro check.
- **Verification:** `npm test` — 10/10 passing, including verbatim-HTML round trip, sender/subject/HTML filtering, free access with `SPINE_FEATURE_PRO_TIER=0`, and merge-flag disable. Inline JS and `server.mjs` pass `node --check`.
- **Merge flag:** `SPINE_FEATURE_MAIL_SCRAPER=0` disables all `/api/mail/*` routes with `404 feature_disabled`.
