# spine.md — New-session handoff + quick-feature playbook

This is the fast-start guide for anyone (human or agent) picking up the Spine.moda prototype. Read this before making changes, then use `README.md` for the dated operator log and `SPINE_REPORT.md` for per-unit merge details.

- Working directory: `/root/workspace/spine`
- Live site: `https://spine.moda` — **never modified by this local prototype**
- Local app: `npm start` → `http://localhost:8787` (or `SPINE_PORT=... node server.mjs`)
- **REMEMBERED RULE — after every task, deploy local (restart).** At the end of every task — even a copy-only/one-line edit — stop the running `npm start` / `node server.mjs` processes and start them again before verifying, without waiting to be asked. `server.mjs` keeps code and state in memory, so a stale process keeps serving the old build. Procedure: find with `ps aux | grep -E "node server\.mjs|npm start"`, `kill` both PIDs, then `npm start` in the background, and confirm `curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8787/` returns `200`. Do this every time — no exceptions.

## 1. What the app is

A single-page operator console (`index.html`, inline CSS/JS) with five agents and a shared client-workspace switcher:

| Agent | Current behaviour |
| --- | --- |
| Spine | Activity feed from `/api/activity` (shared ledger) |
| Booking | Booking slots from `/api/bookings`; QC review of a real pending booking |
| Brand | QUIZ / APP / CREATOR tabs, app preview, landing builder, publish to `/api/apps`, workspace-aware Files & Themes modal |
| Market | Campaign generator → `/api/campaigns/drafts`; Instagram/Meta posting is operator-token gated; free Biovicta mail import panel |
| Payments | Invoice chart/list from `/api/invoices`, MARK PAID action, Meta campaign setup token stays session-only |

Cross-agent handoff: Booking created → QC approval → idempotent invoice → Payments refresh → Market draft linked to the published app → Spine event.

The header workspace picker sets one active client for all agents; it persists in `data.json` and `localStorage`.

## 2. File map

| Path | Role |
| --- | --- |
| `index.html` | The whole UI; thin plugin hook calls plus legacy fallback branches. Plugin scripts use a `?v=` cache-buster — bump it when plugin assets change so devices don’t keep a cached 404 for `config.js`. |
| `server.mjs` | Local dev server, state in `data.json`, proxy for upstream APIs, mail routes, feature API |
| `data.json` | Local mutable state (workspaces, bookings, invoices, drafts, activity, `mailInbox`, `mailProductLine`, `mailTemplates`) |
| `features.json` | Fallback plugin config (source of truth is R2 `spine/features/config.json` when configured) |
| `local.txt` | Local env values/secrets used by `plugins/feature-config.mjs` — **do not paste into docs or chat** |
| `plugins/registry.js` | Registers plugin definitions and exposes `hook`, `call`, `flags`, `renderPanel` |
| `plugins/config.js` | Static browser config for Vercel/deployments; the local server generates this dynamically from R2/`features.json` |
| `plugins/slider-a11y.js`, `modal-a11y.js`, `files-modal.js`, `pro-tier.js`, `mail-scraper.js` | Switchable feature units |
| `plugins/feature-config.mjs` | Server-side config read/write (R2 with 30s cache, local fallback, env overrides) |
| `worker/index.mjs` | Cloudflare Worker source for the production APIs |
| `pages/_worker.js` | Generated deploy copy used by Pages advanced mode |
| `vercel.json` | Rewrites `/api/:path*` and `/customers/:path*` on `spine.moda` to the Pages backend |
| `dist/` | Static deploy copy of the UI + plugin scripts/config |
| `test/*.test.mjs` | Node test suite; uses isolated temp servers so `data.json` is not mutated |
| `README.md` | Operator README + dated Security / Design logs |
| `SPINE_REPORT.md` | Merge-unit report (`SEC-001`, `DES-001`, `MAIL-001`, `PLG-001`, etc.) |

## 3. Feature flags (plug-and-play contract)

Five switchable units: `sliderA11y`, `modalA11y`, `filesModal`, `proTier`, `bio-products` (formerly `mailScraper`).

Precedence (highest first):

1. Browser URL override: `?features=bio-products=0` (also `sliderA11y=0`, etc.; legacy `mailScraper=0` still works)
2. Env override: `SPINE_FEATURE_MAIL_SCRAPER=0` (mapping in `plugins/feature-config.mjs`)
3. Stored config: R2 `spine/features/config.json` → local `features.json`
4. Legacy inline defaults only when the plugin registry is absent

Ways to flip a switch:

- UI: account panel → thumbnail cards for mentioned plugins. Always-on plugins are listed grayed out and still load; `bio-products` is a toggle card that shows/hides the @biovicta.ro HTML-template widget inside the SPINE agent card.
- `PUT /api/features/<id>` with `{"enabled":true|false}`
- `POST /api/feature` alias: `{"id":"bio-products","enabled":false}` (also accepts `{"feature":...}`, path id, or query params; legacy `mailScraper` id maps to the same flag)
- `SPINE_FEATURE_<ID>=0` for a staged server-side disable

`GET /api/features` reports the effective config plus `source: r2 | local`; `/plugins/config.js` injects the same config into the browser. On static deploys (Vercel) there is no server to generate that file, so `plugins/config.js` must be present in the repo — without it the registry sees no enabled features and every plugin, including `bio-products`, appears missing. With a switch off, `index.html` falls back to its legacy branch. Security hardening (`SEC-001`) is always on and has no flag.

## 4. API quick reference

Local routes implemented in `server.mjs`:

| Method | Route | Purpose |
| --- | --- | --- |
| GET/PUT | `/api/features`, `/api/features/<id>` | List/toggle plugins |
| POST | `/api/feature` | Toggle alias (body/path/query id) |
| GET/POST | `/api/workspaces`, `/api/workspaces/active` | Active client workspace |
| GET/POST | `/api/members?action=me\|upgrade\|login\|...` | Demo member + Free/Pro preview |
| POST | `/api/mail/scrape` | Scan inbox → product line |
| GET | `/api/mail/products` | Read product line |
| GET/POST | `/api/mail/templates` | List/save verbatim HTML templates |
| GET | `/api/mail/templates/:id/html` | Serve raw template HTML |
| GET/POST | `/api/bookings`, `/api/bookings/:id/approve` | Bookings + QC approval |
| GET/POST | `/api/invoices`, `/api/invoices/:id/pay` | Invoices + mark paid |
| GET/POST | `/api/campaigns/drafts` | Market drafts |
| GET | `/api/activity` | Shared event ledger |

Live/upstream APIs used by the UI: `/api/apps`, `/api/templates`, `/api/members`, `/api/instagram`. Local workspace switching is not bound to real member auth.

## 5. Syncing this repo between devices / sessions

GitHub is the **source of truth**; Vercel is only a deploy target. Do not use Vercel as the “repo” — it publishes static output but does not keep a pullable working tree.

- Remote: `origin` → `https://github.com/lvirr/spine.git` (private)
- Authenticate GitHub once on the new device (`gh auth login`), or use a PAT/credential helper. Because the repo is private, plain anonymous `git clone` will fail.
- Start on a new device:

  ```bash
  gh repo clone lvirr/spine
  cd spine
  npm install   # no runtime deps today, but safe
  npm test
  ```

  Or, after GitHub credentials are configured: `git clone https://github.com/lvirr/spine.git`.

- Normal update on any device:

  ```bash
  git pull --rebase
  # make changes
  git add -A
  git commit -m "short description"
  git push
  ```

- Secrets are intentionally **not** synced: `local.txt`, `.env*`, `.vercel/`, and `inbox/` are gitignored. Each device needs its own `local.txt` for deploy/cloud operations. Never commit tokens or the `inbox/opencode-export.tar` bundle.
- After pulling, verify a switchable feature with `npm test` and by checking `plugins/config.js` contains the expected flag. A stale device that previously cached the old missing config will get the fix once it pulls the committed `plugins/config.js` and versioned script URLs.
- Deploying remains a separate step: `vercel deploy --prod` from whichever device has a valid `VERCEL_API_TOKEN`. Vercel auto-deploys can be connected to the GitHub repo later, but that still does not replace `git pull` for local code.

## 6. Feature quick reference: Bio-products (`bio-products`, formerly `mailScraper`)

- UI: account panel → **Bio-products** thumbnail toggle. When on, the **Market** agent card shows **MY SHOPPING LIST / PUBLIC LIST** and **BIO-PRODUCTS · @biovicta.ro** → **Scan inbox** → product rows with HTML-template preview → **SAVE TEMPLATE** / **OPEN HTML**. Saving adds a collection to the private shopping list and opens the existing `/shop/<brand>/<slug>` product page with the scraped Biovicta hero image; no new page route. The toggle updates the widget immediately without a page reload.
- UI: account panel → **Inbox** thumbnail toggle shows the latest 3 unread emails on the collapsed SPINE agent card (`GET /api/mail/inbox?limit=3`, `SPINE_FEATURE_INBOX=0` disables).
- Filters: mailbox `Lucian.virtic@gmail.com` (override with `SPINE_MAILBOX`), sender ends `@biovicta.ro`, subject matches the ad regex, body contains `<!doctype html` or `<html`.
- Result: product line in `data.mailProductLine`; saved HTML in `data.mailTemplates.rawHtml` **verbatim** (`savedAsIs: true`, `free: true`).
- Seeded demo yields `Collagen Glow Serum` and `Matcha Ritual Kit`; other messages are skipped with reasons `sender_domain`, `subject`, `no_html_template`, `duplicate`.
- Real mailbox: export mbox and start with `SPINE_MAIL_MBOX_PATH=/path/to/file.mbox npm start`. No credentials are stored; Gmail is never contacted.
- Templates are workspace-scoped (`workspace` or `*`). Raw HTML is unsanitised — review before publishing publicly.
- Disable: `SPINE_FEATURE_BIO_PRODUCTS=0` (or legacy `SPINE_FEATURE_MAIL_SCRAPER=0`) → `404 feature_disabled` for all `/api/mail/*` routes and the SPINE widget stays hidden.

## 7. How to implement a next quick feature (checklist)

1. **Name the unit** (e.g. `MAIL-002`) and decide if it needs a flag. Pure hardening/accessibility fixes can be always-on; staged or optional behaviour should be a plugin.
2. **Server side**
   - Add the route in `server.mjs`.
   - If the route must exist in production, mirror it in `worker/index.mjs` **and** refresh `pages/_worker.js`; note which APIs are local-prototype-only.
   - Keep state additive in `data.json` so old state files still load; migration belongs near the existing mail-state migration at the top of `server.mjs`.
   - Gate switchable routes with `await isEnabled('<id>')`, returning `404 feature_disabled` when off.
3. **Browser side**
   - UI-only change: edit `index.html` directly, keeping the escaped helpers (`escCard`/`escapeHtml`) for any API-supplied value placed in an attribute.
   - Switchable change: create `plugins/<unit>.js`, register a `SPINE_PLUGINS.register({...hooks})` definition, add its `<script src="/plugins/...">` tag in `index.html`, add an entry to `features.json`, and add the id → env key in `plugins/feature-config.mjs`.
   - Keep a legacy branch in `index.html` for flag-off so rollback needs no source edit.
4. **Tests**
   - Add `test/<unit>.test.mjs` following `test/mail-scraper.test.mjs`: copy source files into a temp dir, start an isolated server on a free port, and clean up in `t.after`.
   - Cover the happy path, validation/filtering, flag-off behaviour, and any verbatim/round-trip guarantee.
   - Run `npm test` and `node --check server.mjs`; for inline JS, extract it and run `node --check` too.
5. **Docs**
   - Add a bullet to `README.md` → Current features and a dated entry in the relevant log.
   - Add a merge unit to `SPINE_REPORT.md` with ID, files, enable, verify, rollback, conflicts.
   - Update this `spine.md` table/sections when user-facing behaviour, APIs, flags, or file responsibilities change.
6. **Rollback first**: flip the flag off. Full removal = delete the plugin file/hook + legacy branch, remove the route, and drop the additive data keys. No live-site deploy is part of this workflow.

## 8. Known constraints / do not break

- `data.json` is one mutable object with read-modify-write; fine for a prototype, not high concurrency.
- Local CSRF guard rejects cross-origin mutations that send an `Origin`; Origin-less curl/health checks still work. Keep `nosniff`, `no-referrer`, `SAMEORIGIN` headers.
- `/api/apps` filename/path validation and rate limiting live upstream on `spine.moda`.
- Plugin toggle writes are **not** bound to real member/admin authorization; upstream must gate them. The Cloudflare token in `local.txt` is broad — rotate it and use a scoped token in production.
- Raw saved email HTML is stored and served unsanitised by design; treat it as untrusted if it is published to a public page.
- Existing themes (`waves`, `spine`), agent panels, and API response shapes should stay additive unless a change is explicitly breaking.

## 9. Production deploy to Vercel (spine.moda) — remembered checklist

Hard-won rules from shipping prod. **No Vercel Pro / no extra team member needed.** The `spinee` project is on Vercel **hobby**, team `nc-app`, and production alias **spine.moda**.

**Accounts (don't confuse):**
- **GitHub account = `lvirr`** (repo `lvirr/spine`; `gh auth status` active account `lvirr`). **Vercel account = `lucianvirr`** (member of `nc-app`). "run as lucianvirr" = Vercel; git↔GitHub matching uses `lvirr`.
- There's also an inactive `nSmartyGames` GitHub account on this machine; `gh auth logout -h github.com -u nSmartyGames` removes it. Keep `lvirr` active.

**Git email must match a VERIFIED GitHub email — this is the usual block:**
- `git config --global user.email "lucian.virtic@gmail.com"` **and** `git config user.email "lucian.virtic@gmail.com"` (repo-local overrides global!). `git config --global user.name "spinemoda"`.
- **`lucian.virtic@gmail.com`** is `spinemoda`'s primary + verified + public email (`gh api user/emails`, needs `user` scope). Confirm with `gh auth refresh -h github.com -s user`.
- **Do NOT use** `operator@spine.moda` (commit author that can't match any GitHub account), `spinemoda@gmail.com` (belongs to **`nSmartyGames`**, not `lvirr`), `your-email@example.com`, or `Lucian.virtic@gmail.com`-on-wrong-account.
- Vercel reads the **commit author**, not just `git config`. **Commit first** so `git log -1 --format='%an <%ae>'` shows `<lucian.virtic@gmail.com>`, never `operator@spine.moda`.
- The two Vercel blocks are distinct: (a) *"commit email … could not be matched to a GitHub account"* → git email + commit; (b) *"not a member of the team"* for `operator@spine.moda` → deploy as a member (`lucianvirr`); `operator@spine.moda` need **not** be added (hobby can't add members anyway; that would need Pro, which we don't want).

**Deploy (deploy `dist/`, not repo root `.`):**
```bash
npm test                                   # 19 pass; also `node --check` inline JS
git add -A && git commit -m "..."          # author = lucian.virtic@gmail.com
cd /Users/lucianvirtic/spine/dist
vercel link --project spinee --yes         # inside dist → output dir `.` = dist contents
vercel whoami                              # lucianvirr
vercel deploy --prod --yes                 # NOT `vercel deploy --prod dist` (that spins up a separate `dist` project)
```
- `vercel.json` rewrites `/api/*` + `/customers/*` → `https://spine-api.pages.dev` are in `dist/vercel.json`.
- `.vercel`, `.env*`, `.env.local`, `dist/.env.local` are gitignored; `vercel link` creates `.env.local` (`VERCEL_OIDC_TOKEN`). A `dist/.gitignore` may be auto-added.
- An earlier `vercel deploy --prod dist --yes` created a junk **`dist`** project; delete it in the dashboard. Deployed under `nc-app/spinee`, latest `spinee-*-nc-app.vercel.app`, alias **spine.moda**.
- Verify: `curl -s https://spine.moda/ | grep ...`; production serves new build after short CDN propagation.
- `vercel deploy` can exceed the shell timeout; run in background and wait for completion — **don't kill it** and **don't run two concurrent deploys**.
- `git config user.email` does **not** rewrite existing `operator@spine.moda` commits; commit (or `git commit --amend --reset-author` / rebase) with the right email.
- Inspect: `https://vercel.com/nc-app/spinee` → Deployments; `vercel inspect <deployment>`; promote `vercel deploy --prod`.

**Not part of Vercel deploy:** production APIs live on **Cloudflare Pages `spine-api`** (`worker/index.mjs` → `pages/_worker.js`, R2). Vercel ships only the UI. Backend renames (e.g. agent key `brainy`→`spine`, `spine-api.pages.dev`) need a separate Cloudflare redeploy; note UI is additive-safe regardless. (spine.md §8 rollback/flag rules still apply.)

## 10. Session memory — `spinemoda@gmail.com`, `proTier`, Cloudflare limits, build 2

(No built-in cross-session memory; persisted here. `spine.md §9` = prod Vercel checklist.)

**Identities.**
- Testing/operator email here: **`spinemoda@gmail.com`**. (Same address also exists on GitHub `nSmartyGames`; active GitHub is **`lvirr`**; git `lucian.virtic@gmail.com`→`lvirr`; Vercel `lucianvirr`, team `nc-app`, `spinee`, **hobby**.) 
- App Account page must show **`spinemoda · lucian.virtic@gmail.com`**, **not** `Spine Operator · operator@spine.moda`, not `spinemoda@gmail.com`, via client `normalizeMember` (+ server `Spine Operator`→`spinemoda`, `operator@spine.moda`→`lucian.virtic@gmail.com`, but production `/api/members` is **Cloudflare**, see below). `1/10 brands` + ` · Pro` retained; `Pro (local demo)` removed. 
- **`proTier` `Pro` = app-local "no billing", NOT Vercel Pro / NOT Cloudflare.** Keep Vercel `nc-app/spinee` **hobby**; no `operator@spine.moda` team member; `operator@spine.moda` isn't a GitHub account.

**Cloudflare limits (free plan, ~91%→100% daily Workers/Pages Functions; resets ~tomorrow).**
- Production APIs = **Cloudflare `spine-api`** (Pages advanced-mode `pages/_worker.js`, `worker/index.mjs`, R2 `spine`, `spine-api.pages.dev`, alias used in `vercel.json`). Vercel rewrites `/api/*` + `/customers/*` → `spine-api.pages.dev`. **Static spine.moda (Vercel) stays up; `/api/*` may 429 until CF reset.**
- **`https://3b7b0fd3.spine-api.pages.dev`** = a **per-deploy CF Pages preview** alias (`<hash>.spine-api.pages.dev`); **not** the spine.moda production API. Production uses `spine-api.pages.dev`.
- **Do NOT redeploy `spine-api`, do NOT call Cloudflare API, no `wrangler`, no CF token.** Vercel-only. 
- **Why both Vercel AND Cloudflare:** Vercel = static frontend + rewrites; Cloudflare = backend `/api/*` + `/customers/*` + R2. 

**Build 2 (CF usage minimum; no CF calls).**
- `spineApiRead(url, ttl)` read-through cache + in-flight de-dupe; `SPINE_READ_TTL=3000`; `spineApiReadInvalidate()`. 
- `refreshSpineData()` **batched** `Promise.all`, **always fresh** + `spineApiReadInvalidate` + `ttl=0`, **no re-polling**; cache `GET /api/members?action=me`; **invalidate on writes** (`PUT /api/features/<id>`, member changes, `refreshSpineData`). 
- `GET /api/features` + `/plugins/config.js` + `/plugins/*` + `/templates/*` + static = **Vercel**, not CF. `/plugins/config.js` `window.SPINE_FEATURE_CONFIG`. 

**`proTier` not displayed for `spinemoda@gmail.com` (or any email) locally — NOT a CF issue.**
- `renderPanel` → **`.plugin-thumb` card** (generated SVG thumb + short title + short description + `aria-pressed`, click enable/disable, **no checkbox**), **only `mentioned`**, **`proTier` only**, `PUT /api/features/proTier`. 
- `proTier` **active**; `renderPanel` uses `window.SPINE_FEATURE_CONFIG`, **not** `/api/members`; **not** email/`plan`. 
- Requires **`isAccount`** (`openAuthModal('account')` + signed-in `spineMember`), `window.SPINE_PLUGINS`, `proTier` `registered` + `enabled` + `!hidden`, `pluginsPanel`. 
- **Panel cleanup:** `#authCancelBtn` Cancel **removed**; `.auth-close` **X top-right** on `.auth-card`, `aria-label="Close"`. 
- **Some functions won't work locally** because local `server.mjs` has **no CF `spine-api`**, no R2, no CF quota, demo `/api/members`, no operator-token `/api/instagram`, etc.; `npm test` uses isolated temp servers. `proTier` **display** itself works locally. 
- **`spinemoda@gmail.com`.** not `spinemoda` in the app; `normalizeMember` only rewrites `Spine Operator`/`operator@spine.moda`. 

**Localhost deploy (remembered):** **after every task** (even a copy-only edit), proactively kill the existing `npm start` + `node server.mjs` PIDs and run `npm start` again — no need to be asked; confirm `http://localhost:8787` returns 200.

**Vercel prod deploy** (unchanged): `npm test`, commit w/ `lucian.virtic@gmail.com`, `cd dist && vercel deploy --prod --yes`, `spinee`, `lucianvirr`, **no CF**. Deploy is **Vercel**; spine.moda APIs still hit CF. 

**Naming.** Spine · Booking · Brand · Market · Payments; **Celtic Salt** in Market; `proTier`; agent `spine` key; `renderPanel` mentioned-only; hover-outline thumb agent cards; logo removed; slogan `YOUR BRAIN SYSTEM FOR AI AGENTS`. `spine-api` NOT renamed.
