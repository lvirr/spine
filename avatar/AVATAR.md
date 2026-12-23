# Avatar + Instagram memory

## Avatar (consistency rule)
- Coach name: **Soul**. Instagram account: **@soultraineragent**.
- Source: the bodybuilder coach from `instagram/coach_launch.mp4` (first video).
- Rule: EVERY future video/image of the coach MUST reuse the same identity —
  Soul ID (`--soul-id`) once trained, or Seedance `omni_reference` with a frame
  from `avatar/` until then. Never generate a new random face.
- Soul training: pending — needs a one-word name + 5–20 face shots.
  Frames extracted from the launch video live in `avatar/frames/`.
- Soul ID: `c6a367f4-6f8c-4d04-a3f1-a035b532f3e2` (variant: soul-cinematic, trained 2026-10-10 from launch-video frames). Use `--soul-id` in every Soul/generation call.

## Instagram pipeline
- Format: 9:16 reels (Seedance `--aspect_ratio 9:16`), captions with webinar CTA.
- Deps: `ffmpeg` (crops/frames), `instagrapi` (pip) + `instagram/post_reel.py`.
- Account creation is manual (IG app + phone/2FA). Posting needs
  `IG_USERNAME` / `IG_PASSWORD` env vars. Never commit credentials.
- Content pillars: Tyson push-up program (beginner→advanced), eating habits,
  daily bodybuilding routine, free webinar announcements.
- Hero product (2026-10-10 research): **Creatine monohydrate 5g + Ashwagandha
  KSM-66 600mg** — most viral all-natural/organic muscle stack on TikTok/IG.
  Ad built in `instagram/build_ad.py` → `soul_creatine_ad_9x16.mp4` (9:16,
  hook + ticker + I WANT THIS CTA → allibuild.com/dpstore). Silent source —
  add trending audio in IG app at post time.
- Split funnel (2026-10-10): `instagram/build_ads_split.py` → `soul_energy_ad_9x16_small.mp4`
  (3PM CRASH? STOP COFFEE! / CREATINE 5g + CORDYCEPS / +ENERGY +FOCUS -JITTERS / I WANT ENERGY)
  + `soul_muscle_ad_9x16_small.mp4` (NO PUMP? NO GROWTH. / CREATINE 5g + WHEY ISOLATE /
  +STRENGTH +RECOVERY +SLEEP / I WANT GROWTH). Both 720x1280 10s, CTA allibuild.com/dpstore,
  captions in `soul_energy_caption.txt` / `soul_muscle_caption.txt` (dpstore direct, no webinar).
