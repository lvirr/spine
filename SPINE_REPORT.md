# Spine.moda — Feature Merge Report

Purpose: keep each daily improvement as a self-contained, plug-and-play merge unit so it can be folded into a future consolidated spine report or upstream branch without collateral edits.

- Source tree: `/root/workspace/spine`
- Baseline snapshot (before this run): `/tmp/opencode/spine-baseline/`
- Live site: https://spine.moda (never modified)
- Fast handoff + quick-feature playbook: [`spine.md`](spine.md)

## Merge-unit format

Each unit below records:

| Field | Meaning |
| --- | --- |
| ID | Stable short name, e.g. `SEC-001` |
| Owner | Scheduled task that produced it |
| Files | Exact files touched |
| Enable | How to turn the feature on/off (flag, route, or UI control) |
| Verify | Command or check that proves it works |
| Rollback | Minimal action to undo just this unit |
| Conflicts | Notes for merging alongside other units |

## Feature flags (plug-and-play contract)

Since `PLG-001`, each non-security unit is also a registered plugin. The runtime source of truth is the plugin registry, seeded by `window.SPINE_FEATURE_CONFIG` from `/plugins/config.js`. The server reads its config from R2 (`spine/features/config.json`) with a 30-second cache and falls back to local `features.json`. `GET/PUT /api/features` exposes the switches, with `POST /api/feature` available as a POST-only toggle alias; the account panel renders mentioned plugins as thumbnail cards (`proTier`, `bio-products`), lists automatic plugins grayed out as always on, and the renamed `bio-products` unit controls the @biovicta.ro HTML-template widget in the SPINE agent card. Env flags (`SPINE_FEATURE_<ID>=0`) and `?features=id=0` still override the stored config for staged rollouts and rollbacks.

For an upstream merge, set every entry in `features.json` to `false` (or omit the R2 config) and enable units deliberately. Locally the defaults remain `true` so the current prototype is unchanged.

- Precedence: URL `?features=<id>=0` and `SPINE_FEATURE_<ID>=0` overrides win; then the stored plugin config (R2 → local `features.json`); then the inline `true` defaults used only when no plugin registry is loaded.
- Client (`index.html`): `SPINE_FEATURES` is kept for legacy/build compatibility but is overwritten by `SPINE_PLUGINS.flags()`. Per-run overrides still use `?features=sliderA11y=0,proTier=0,modalA11y=0`.
- Server (`server.mjs`): `SPINE_FEATURE_PRO_TIER=0` disables the Pro route and forces Free limits; `SPINE_FEATURE_MAIL_SCRAPER=0` disables all `/api/mail/*` routes. The same IDs drive `/api/features`.
- With switches off, the legacy slider/modal/mail/files rendering and Free-tier limits are restored; existing themes and API contracts are unchanged. SEC-001 has no flag because hardening should not be optional.
- MAIL-001 is free for all users (not a Pro feature); its switch exists only for staged merges.

## Units

### BIO-001 — Brand rename + bio-products widget in the SPINE agent card

- **Owner:** local session (2026-11-29)
- **Files:** `index.html`, `dist/index.html`, `plugins/registry.js`, `plugins/mail-scraper.js`, `plugins/feature-config.mjs`, `plugins/config.js`, `features.json`, `server.mjs`, `worker/index.mjs`, `pages/_worker.js`, `test/mail-scraper.test.mjs`, `test/design-utility.test.mjs`, docs
- **Change:** agent label/copy “My Brand” → “Brand”; `mailScraper` plugin renamed to `bio-products` with legacy id/env aliases; the free @biovicta.ro product-ad widget moved from the Market card into the SPINE agent card and previews the ad HTML template in a sandboxed frame. Toggling the plugin in the account panel shows/hides the widget immediately via a `featureToggle` hook. Fixed a syntax error in `plugins/registry.js` (unquoted `bio-products` object key) that prevented all plugins from loading locally.
- **Enable:** account panel → **Bio-products** thumbnail toggle; API `PUT /api/features/bio-products {"enabled":true|false}` (legacy `mailScraper` id accepted); `SPINE_FEATURE_BIO_PRODUCTS=0` or `SPINE_FEATURE_MAIL_SCRAPER=0` disables.
- **Verify:** `npm test` — 21/21 passing; `curl http://localhost:8787/plugins/config.js` includes `bio-products`; open the SPINE agent card to see the widget.
- **Rollback:** keep the legacy aliases and flip `features.json` `bio-products.enabled` to `false`; revert the widget markup in `index.html`/`dist/index.html`.
- **Conflicts:** same `index.html` regions as plugin/design units; keep the mentioned-only `renderPanel` contract.

### SEC-001 — Escaping hardening + local CSRF/response headers

- **Owner:** `spine-security-daily` (2026-11-26)
- **Files:** `index.html`, `server.mjs`, `package.json`, `test/security.test.mjs` (new)
- **Change:** `escCard()`/`escapeHtml()` now encode `"` and `'` in addition to `&<>`; iframe `src`, editor filename, and dashboard link attributes use the escaped helpers. Local server rejects cross-origin mutations with `403 csrf_rejected` (Origin-less clients still work) and sends `nosniff`, `no-referrer`, `SAMEORIGIN` on local responses.
- **Enable:** always-on hardening; no flag needed. Set a custom `Origin` on mutating requests to exercise the CSRF guard.
- **Verify:** `npm test` (3/3: escapers, template regression guards, live local-server headers/CSRF); extracted inline JS passes `node --check`.
- **Rollback:** restore the four files from `/tmp/opencode/spine-baseline/`; remove the `test` script from `package.json`.
- **Conflicts:** touches the same `index.html` regions as design/Pro units — merge by keeping both escapers and the Pro/slider markup. Security log entry is isolated in README.
- **Remaining risk:** `/api/apps` filename/path validation and rate limiting still live on `spine.moda`; local workspace switching is not bound to member auth; operator token remains in `sessionStorage`.

### DES-001 — Waves slider keyboard access + local Pro upgrade path

- **Owner:** `spine-design-utility-daily` (2026-11-26)
- **Files:** `index.html`, `server.mjs`, `test/design-utility.test.mjs` (new), `README.md` (Current features + Design & utility log)
- **Change (a11y):** slider dots leave `aria-hidden`, become a labelled `role="group"` with `aria-current`, and announce the active agent through a polite live region. They are built once so keyboard focus survives slide changes.
- **Change (Pro):** `Pro — $19/month` demo tier. Free = 2 brands / 2 workspaces / 50 events; Pro = 10 / 10 / 200 with priority publishing + Instagram scheduling. Account panel gains an "Enable Pro (demo)" button; it only flips a local flag — no billing, payment, account, or live-site changes.
- **Rationale:** the 2-brand cap fits solo operators; agencies running repeated client handoffs gain value from more workspaces and a reviewable cross-agent history. $19 stays below a single client seat.
- **Enable:** `SPINE_FEATURES.sliderA11y` and `SPINE_FEATURES.proTier` (client), `SPINE_FEATURE_PRO_TIER` (server). Off restores legacy dots and Free limits.
- **Verify:** `npm test` — 7/7 passing (a11y markup, focus-stable dots via DOM stub, flag-off legacy rendering, Free → Pro API on an isolated temp server, plus 3 security checks); inline JS and `server.mjs` pass `node --check`. `SPINE_FEATURE_PRO_TIER=0` was also curl-checked: Free limits returned and upgrade answered `feature_disabled`.
- **Rollback:** set both flags to `0` to disable without editing; for a full removal, restore the two source files from the baseline and delete `test/design-utility.test.mjs`. `data.json` stays on the Free tier.
- **Conflicts:** shares `index.html` with SEC-001 — keep the escapers when cherry-picking. README entry is isolated in the Design & utility log.
- **Top remaining opportunity:** modal focus management (`filesModal`, `brandModal`, `qcModal`, `authModal` need a shared open/close helper with focus move, Tab trap, and focus restore).

### MAIL-001 — Free Biovicta mail scraper → verbatim product templates

- **Owner:** manual addition (2026-11-26), kept in the same plug-and-play format
- **Files:** `server.mjs`, `index.html`, `data.json`, `test/mail-scraper.test.mjs` (new), `README.md`
- **Change:** scans mailbox `Lucian.virtic@gmail.com` for senders ending `@biovicta.ro`, keeps product-ad subjects that contain an HTML email template, and exposes the result as a product line. The Market card has a FREE import panel: **Scan inbox**, then **SAVE TEMPLATE** stores the email HTML exactly as received; **OPEN HTML** serves it raw as a reusable product page template.
- **APIs:** `POST /api/mail/scrape`, `GET /api/mail/products`, `GET/POST /api/mail/templates`, `GET /api/mail/templates/:id/html`. No Pro/member gate — available to every spine.moda user.
- **Sources:** seeded `data.mailInbox` locally; `SPINE_MAIL_MBOX_PATH` switches to a real exported mbox. No passwords are stored and neither Gmail nor the live site is contacted.
- **Enable:** on by default; `SPINE_FEATURE_MAIL_SCRAPER=0` returns `404 feature_disabled` for `/api/mail/*`.
- **Verify:** `npm test` — 10/10 passing (verbatim HTML round trip, sender/subject/HTML filtering, free access with Pro disabled, merge-flag disable, plus prior units); inline JS and `server.mjs` pass `node --check`.
- **Rollback:** set `SPINE_FEATURE_MAIL_SCRAPER=0` to hide the feature without edits; full removal = drop the mail fields from `data.json`, the Market panel, and `test/mail-scraper.test.mjs`.
- **Conflicts:** `data.json` gains three additive keys; `index.html` Market card and `server.mjs` router are the only touched regions. No conflict with SEC-001/DES-001.

### PLG-001 — On/off plugin registry for merge units

- **Owner:** manual merge architecture decision (2026-11-28)
- **Files:** new `plugins/registry.js`, `plugins/slider-a11y.js`, `plugins/modal-a11y.js`, `plugins/files-modal.js`, `plugins/pro-tier.js`, `plugins/mail-scraper.js`, `plugins/feature-config.mjs`, `features.json`; modified `index.html`, `server.mjs`, `test/design-utility.test.mjs`, `test/mail-scraper.test.mjs`, `test/security.test.mjs`, `README.md`.
- **Change:** the five switchable units (`sliderA11y`, `modalA11y`, `filesModal`, `proTier`, `mailScraper`) moved from inline code into registered plugin files with named hooks. `index.html` keeps thin hook calls plus legacy fallback branches. `server.mjs` serves `/plugins/*.js`, injects `window.SPINE_FEATURE_CONFIG` from `/plugins/config.js`, exposes `GET/PUT /api/features`, and gates Pro/mail server routes with the same config. Config is read from R2 key `spine/features/config.json` (30-second cache) with local `features.json` fallback.
- **Enable:** account panel → On/off switches for user-input plugins (automatic plugins are grayed out and load by default; `mailScraper` is hidden but loaded), `PUT /api/features/<id>` with `{"enabled":true|false}`, or `POST /api/feature` with `{"id":"<id>","enabled":true|false}` (POST-only alias). Env flags (`SPINE_FEATURE_<ID>=0`) and `?features=<id>=0` still override stored config for staged rollouts. For an upstream merge, set `features.json` entries to `false` (or omit the R2 object) and enable deliberately.
- **Verify:** `npm test` — 15/15 passing, including plugin hook wiring, focus-stable slider dots, modal Tab trap/focus restore, workspace-aware files modal, Pro API, plugin toggle API/config script, scraper, escaping and CSRF checks. Live check: `/api/features` returns `source: r2` after the first write, `/plugins/config.js` reflects the toggle, and a toggle-on/off round trip was restored to all-enabled.
- **Rollback:** flip a switch off (no source edit); or remove the `<script src="/plugins/...">` tags to restore inline-only behavior. The legacy branches in `index.html` cover off states for slider, modal, files, Pro and mail.
- **Conflicts:** touches the same `index.html`/`server.mjs` regions as SEC-001, DES-001 and MAIL-001 — when cherry-picking, keep the escapers and move each unit's feature code into its plugin hook. Test helpers now copy `plugins/` and `features.json` into their temp server directories.
- **2026-11-29 follow-up:** the account panel now renders only `needsInput` plugins (`filesModal`, `proTier`) as switches; automatic plugins (`sliderA11y`, `modalA11y`) are listed disabled and grayed out under **Always on**; `mailScraper` is marked `hidden` so it keeps loading for Biovicta scraping but no longer appears as a user switch.
- **Remaining risk:** plugin writes are not bound to real member/admin authorization (local CSRF guard only); upstream must gate `PUT /api/features` and the `POST /api/feature` alias. The Cloudflare token in `local.txt` is broad and was shared in chat — rotate it and use a scoped R2 token in production.

## Merge checklist

1. Pull the baseline snapshot diff for the unit only, including its `plugins/*.js` file and registry entry if it is a switchable unit.
2. Enable only that unit's plugin/flag (account panel, `PUT /api/features/<id>`, `?features=<id>=1`, or `SPINE_FEATURE_<ID>=1`); leave other switches off.
3. Run the unit's verification command (or the full `npm test` for cross-unit safety).
4. Copy the unit's README log entry into the target report under its dated heading.
5. Once accepted upstream, either keep the plugin disabled at the registry level or remove the plugin file plus its hook calls and restore the legacy branch.
