# Project memory — spine (spine.moda)

Persistent context for future sessions. Keep this file updated when durable facts change.

## What this repo is
- `spine.moda` — "Your brain system for AI agents." Single-page HTML app (`index.html`, ~4.8k lines inline CSS/JS) + local Node dev server (`server.mjs`) + Cloudflare Worker backend (R2) + Vercel rewrites.
- Remote: `https://github.com/lvirr/spine.git` (private). Local clone at `/Users/adi/spine`, branch `main`.
- Run: `npm start` → http://localhost:8787. Test: `npm test` (node --test).

## Environment (this machine)
- **Node.js is NOT system-installed.** Installed v22.14.0 (official arm64) at `~/.local/opt/nodejs`, added to `~/.zshenv` PATH. Use `export PATH="$HOME/.local/opt/nodejs/bin:$PATH"` in non-interactive shells.
- No `gh` CLI; git over HTTPS works without prompting now (credential helper resolved). SSH to GitHub fails (no keys).
- `data.json` is **mutable live state** — the dev server rewrites it on writes. Before committing seed changes: stop the server, `git checkout -- data.json`, then re-apply intended edits. Server holds state in memory and will clobber file edits made while it runs.

## Gotchas learned
- **biovicta.ro rate-limits automation**: returns HTTP 429 to non-browser user-agents. Scraper now sends a browser UA (`server.mjs` const `UA`). Tests must not hit the live site — use `SPINE_TEST_BIOVICTA_FIXTURE` env to pin a local fixture file.
- Seed ads live in `data.json` → `mailInbox[].bodyHtml` (fake Biovicta emails `msg_bv_*`). Their "Shop now" hrefs are the "seed-ad links"; keep them on live `/products/<slug>` paths (dead ones were `/product/<slug>`).
- Pro tier caps: `maxApps` Pro = **10** (not 999); Free = 1. `proTier` feature flag gates Pro limits; local admin (`lucianvirtic`) gets Pro when flag on.
- In JS template literals inside `index.html`, do NOT over-escape as `\${...}` — that prints literal `${...}` text. Use plain `${...}`.

## Instagram pipeline (moved from `~/Documents/claude/nc` on 2026-12-23)
- `instagram/`: `post_reel.py` (instagrapi upload), `build_ad.py` / `build_ads_split.py` (9:16 ads from `coach_launch.mp4`), `atlas/` reel scripts, captions, renders. `avatar/`: `AVATAR.md` (Soul coach identity + pipeline notes), `board_text.py`, `frames/`.
- Run from spine root (scripts use cwd-relative `instagram/...` paths), e.g. `instagram/.venv/bin/python instagram/post_reel.py ...`. Atlas scripts resolve paths from their own location.
- Venv NOT moved (absolute paths). Rebuilt 2026-12-23 from `instagram/requirements.txt`. opencv pinned `4.10.0.84`: the 5.0.x wheel links Homebrew libs (imath/openexr/libavif) missing on this Intel Mac. 4.10 is the newest x86_64 macOS wheel that imports.
- Ad renders (`soul_*_ad_9x16*`, `soul_creatine_ad_9x16.avi`) were deleted by the user on 2026-12-23. Regenerate with the build scripts. Outputs are silent (cv2 writer drops audio).
- `.gitignore` tracks scripts/captions only (media, venv, `instagram/*.json` session files excluded). `.vercelignore` excludes `instagram/` + `avatar/` so nothing there deploys publicly.
- Posting needs `IG_USERNAME` / `IG_PASSWORD` env. Never commit the instagrapi session JSON (it is login state).
- `/api/instagram` (Worker): Meta creds live in `state.instagramCredentials`. GET never returns the token. `DELETE` clears the token only; `DELETE ?queue=1` clears the post queue. `instagramPosts` is a queue only: nothing executes posting.
- Local dev proxies `/api/*` to `https://spine.moda` (`server.mjs` UPSTREAM), so the local Instagram UI writes to PRODUCTION state. Test the Worker via `test/instagram-api.test.mjs` (fake R2), never the live site.

## Auth (Google sign-in via Clerk)
- Login = "Continue with Google" when `CLERK_PUBLISHABLE_KEY` + `CLERK_SECRET_KEY` are in `.env.local`. Keys unset → old demo login (tests depend on it).
- `.env.local` is gitignored. Holds AIRTABLE_* (copied from localbiz), ADMIN_EMAIL, CLERK_* (new Clerk app for spine, not localbiz's `just-osprey-25`). Never print or commit.
- Server code: `plugins/auth/clerk.mjs` (session JWT verify, Clerk Backend user fetch), `plugins/auth/airtable-members.mjs` (DPS base `appxwsGR6DRlp3uR7`, Users + Memberships). Formulas must use Airtable FIELD IDs (display names 422).
- clerk-js pinned 6.50.1 (6.50.6 too new under the 2-week rule).
- Production worker (spine.moda) not wired yet; still demo login.
- Memory detail: `/Users/lucianvirtic/.claude/projects/-Users-lucianvirtic-spine/memory/`.

## Test baseline
- 59/59 passing on the working tree (2026-12-23): 43 baseline at `f3a595d` + 7 in `test/clerk-auth.test.mjs` + 8 in `test/instagram-api.test.mjs`. `test/app-limits.test.mjs` expectation for `BRANDI_MENU` fixed to match `index.html` (was failing at HEAD). If tests regress, first suspect `data.json` drift from a running dev server.