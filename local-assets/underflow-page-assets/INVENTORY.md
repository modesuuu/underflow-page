# Zero clone study — asset inventory (up to the tunnel only)

Source: https://why.zero.university/
Branch: `page2/3d-test` (workspace `landingpage-underflow`)
Scope: clone up to the tunnel, BEFORE the "Introducing" 0 BZ city finale.
Purpose: LOCAL STUDY ONLY. These are Zero's proprietary assets. Do NOT publish them,
do NOT ship them in the Underflow landing page. For a real landing page, rebuild
equivalent assets (models, textures, copy) from scratch.

Downloaded: 2026-12-05, 46 files, ~5,2 MB total (44 original + frost_normal.webp and nav_logo_white.svg added 2026-12-05, step 1 of the loader+ice rebuild). All magic bytes verified on the VM
(GLB = `glTF`, KTX2 = KTX2 header, WebP = RIFF/WEBP, MP3 = MPEG/ID3, MP4 = ftyp,
OTF = OTTO). Zero download failures — no 404s.
City/world/clouds assets were deliberately NOT downloaded (world.ktx2, clouds.ktx2)
— they belong to the 0 BZ finale, out of scope.

Stage assignment is inferred from the bundle's stageAssets lists and filenames;
it is a study guide, not a verified fact for every file.

## Models — `models/` (9 files)

| File | Size (bytes) | Original URL | Stage |
|---|---|---|---|
| loader_hand.glb | 11664 | https://why.zero.university/assets/models/loader_hand.glb | Loader |
| fancy_hand_2.glb | 386196 | https://why.zero.university/assets/models/fancy_hand_2.glb | -100 BZ (green hand) |
| human_hand_1.glb | 352084 | https://why.zero.university/assets/models/human_hand_1.glb | -100 BZ |
| human_hand_2.glb | 230344 | https://why.zero.university/assets/models/human_hand_2.glb | -75 BZ (Creation of Adam) |
| camera_1.glb | 19476 | https://why.zero.university/assets/models/camera_1.glb | -100 BZ |
| camera_2.glb | 25512 | https://why.zero.university/assets/models/camera_2.glb | -75 / -50 BZ |
| stage2_glass-shatter.glb | 309104 | https://why.zero.university/assets/models/stage2_glass-shatter.glb | -50 BZ (glass smash) |
| glass_shards.glb | 156336 | https://why.zero.university/assets/models/glass_shards.glb | -50 BZ (shards) |
| tunnel_new_new.glb | 9944 | https://why.zero.university/assets/models/tunnel_new_new.glb | Tunnel (before Introducing) |

## KTX2 atlases — `atlases/` (6 files)

| File | Size (bytes) | Original URL | Stage |
|---|---|---|---|
| garden-godrays.ktx2 | 690456 | https://why.zero.university/assets/atlases/garden-godrays.ktx2 | Loader / -100 BZ (god rays) |
| human_hands.ktx2 | 155648 | https://why.zero.university/assets/atlases/human_hands.ktx2 | -100 / -75 BZ |
| shards-petals-coins.ktx2 | 169256 | https://why.zero.university/assets/atlases/shards-petals-coins.ktx2 | -100 / -50 BZ |
| texts.ktx2 | 540162 | https://why.zero.university/assets/atlases/texts.ktx2 | All stages (headline text) |
| leather-money-shreds.ktx2 | 208332 | https://why.zero.university/assets/atlases/leather-money-shreds.ktx2 | -50 BZ (money) |
| board-certificates.ktx2 | 177389 | https://why.zero.university/assets/atlases/board-certificates.ktx2 | -25 BZ (certificates) |

## Textures — `textures/` (7 files)

| File | Size (bytes) | Original URL | Stage |
|---|---|---|---|
| matcap-hand.webp | 7710 | https://why.zero.university/assets/textures/matcap-hand.webp | -100 BZ (hand material) |
| matcap-certificate.webp | 2922 | https://why.zero.university/assets/textures/matcap-certificate.webp | -25 BZ |
| stage2_background2.webp | 11408 | https://why.zero.university/assets/textures/stage2_background2.webp | -50 BZ |
| stage3_background1.webp | 23568 | https://why.zero.university/assets/textures/stage3_background1.webp | -25 BZ / tunnel |
| stage3_money-hand.webp | 44442 | https://why.zero.university/assets/textures/stage3_money-hand.webp | -50 BZ (money hand) |
| origami_certificate.webp | 19464 | https://why.zero.university/assets/textures/origami_certificate.webp | -25 BZ |
| frost.webp | 145028 | https://why.zero.university/assets/textures/frost.webp | Shared (frosted glass) |
| frost_normal.webp | 136534 | https://why.zero.university/assets/textures/frost_normal.webp | Loader (ice normal map, `uIceNormalTxt`) — was missing, added 2026-12-05 step 1 |

## Brand — `brand/` (1 file)

| File | Size (bytes) | Original URL | Stage |
|---|---|---|---|
| nav_logo_white.svg | 3413 | https://why.zero.university/assets/brand/nav_logo_white.svg | Loader (white Zero logo drawn into the loader canvas during the number→logo transition) — was missing, added 2026-12-05 step 1 |

## Audio — `audio/` (13 files)

| File | Size (bytes) | Original URL | Stage |
|---|---|---|---|
| amb_stage1.mp3 | 230472 | https://why.zero.university/assets/audio/amb_stage1.mp3 | -100 BZ ambient |
| amb_stage2-3.mp3 | 114228 | https://why.zero.university/assets/audio/amb_stage2-3.mp3 | -75 / -50 BZ ambient |
| amb_stage4-5.mp3 | 335592 | https://why.zero.university/assets/audio/amb_stage4-5.mp3 | -25 BZ / tunnel ambient |
| fx_glass-shatter.mp3 | 20592 | https://why.zero.university/assets/audio/fx_glass-shatter.mp3 | -50 BZ |
| fx_hand-entry.mp3 | 5112 | https://why.zero.university/assets/audio/fx_hand-entry.mp3 | -100 BZ |
| fx_whoosh.mp3 | 5364 | https://why.zero.university/assets/audio/fx_whoosh.mp3 | Transitions |
| fx_click.mp3 | 2016 | https://why.zero.university/assets/audio/fx_click.mp3 | UI |
| fx_loader.mp3 | 76847 | https://why.zero.university/assets/audio/fx_loader.mp3 | Loader |
| fx_hold-button.mp3 | 35660 | https://why.zero.university/assets/audio/fx_hold-button.mp3 | TAP HOLD (-75 / -25) |
| fx_loader-drag.mp3 | 7461 | https://why.zero.university/assets/audio/fx_loader-drag.mp3 | Draw-a-zero gate |
| fx_money-burn.mp3 | 12980 | https://why.zero.university/assets/audio/fx_money-burn.mp3 | -50 BZ |
| fx_xp-topup.mp3 | 20940 | https://why.zero.university/assets/audio/fx_xp-topup.mp3 | XP (all stages) |
| fx_tunnel.mp3 | 19316 | https://why.zero.university/assets/audio/fx_tunnel.mp3 | Tunnel |

## Video — `videos/` (2 files)

| File | Size (bytes) | Original URL | Stage |
|---|---|---|---|
| stage2_background_video-desktop.mp4 | 300191 | https://why.zero.university/assets/videos/stage2_background_video-desktop.mp4 | -50 BZ background |
| stage2_background_video-mobile.mp4 | 46770 | https://why.zero.university/assets/videos/stage2_background_video-mobile.mp4 | -50 BZ background (mobile) |

## Fonts — `fonts/` (4 files, self-hosted OTF)

| File | Size (bytes) | Original URL | Stage |
|---|---|---|---|
| PPSupplySans-Regular.otf | 45632 | https://why.zero.university/assets/fonts/PPSupplySans-Regular.otf | Shared (UI / sans) |
| Bethany Elingston.otf | 37188 | https://why.zero.university/assets/fonts/Bethany%20Elingston.otf | Shared (script capitals) |
| PPSupplyMono-Regular.otf | 23996 | https://why.zero.university/assets/fonts/PPSupplyMono-Regular.otf | Shared (mono UI) |
| STKBureau-SerifBook.otf | 58312 | https://why.zero.university/assets/fonts/STKBureau-SerifBook.otf | Shared (serif headlines) |

Plus Google Fonts (not downloaded, loaded from Google in the original):
Caveat 700, Google Sans Code 400/700, Google Sans Flex 500, Inter 400/500/600,
Newsreader 400/500.

## UI — `ui/` (3 files)

| File | Size (bytes) | Original URL | Stage |
|---|---|---|---|
| xp.webp | 2896 | https://why.zero.university/assets/ui/xp.webp | HUD, all stages |
| cursors_atlas.webp | 4990 | https://why.zero.university/assets/ui/cursors_atlas.webp | Custom cursor, all stages |
| congrats.webp | 6706 | https://why.zero.university/assets/ui/congrats.webp | End / congrats (past tunnel — included per brief, not in scope to clone) |

## Tech notes (from the bundle, verified 2026-12-05)

- Main bundle: `/assets/main-BYq3OzcY.js` (1,220,936 bytes), CSS `/assets/main-yeWZtezw.css` (20,109 bytes).
- Libraries in bundle: GSAP (33 hits), ScrollTrigger (2), THREE (215), WebGLRenderer (42),
  GLTFLoader (27), DRACO (15). Lenis: 0 hits — no Lenis.
- No city/world/clouds assets downloaded, by design.
