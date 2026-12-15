# The Way Home / 回家的路 (v1.1, multiplayer companion walk)

> *An imagined homecoming, dedicated to Jacky Liang.*
> *一段想象中的回家之路，谨以此献给 Jacky Liang。*

A cooperative, gentle pixel-art browser game where players register as neighbors and walk Jacky Liang home together on a snowy New York night: off the subway platform, down a snowy street, along a brownstone SantaCon block, up to his building's front door to say goodbye, and then watch through the warm apartment cutaway as his family welcomes him in for a steaming bowl of noodles. There are no fail states, and the dinner at the end has no time limit.

Built with TypeScript, HTML5 Canvas 2D (2:1 isometric, native `640×360`, integer nearest-neighbor scaling only), accessible HTML overlays, a procedural Web Audio API soundscape, and a zero-dependency Node.js WebSocket + community ledger server (`server/`). When served statically without `/ws`, the game falls back seamlessly to local companion mode.

The earlier polish pass (direction, audit, punch list, decisions) is documented in [`docs/polish-pass.md`](docs/polish-pass.md).

---

## Run & build

Requires Node.js 20+ (tested with Node 22.16).

```bash
npm install
npm start            # builds dist/ and starts the unified HTTP + WebSocket server → http://127.0.0.1:4173/
npm run server       # starts the multiplayer server against an existing dist/ (HOST, PORT env vars supported)
npm run dev          # Vite dev server → http://127.0.0.1:5173/ (proxies /ws and /api to 127.0.0.1:4173)
npm run typecheck    # tsc --noEmit
npm run build        # tsc --noEmit && vite build → dist/
```

### Live multiplayer rooms & community ledger

- **Visual Character & Animal Studio:** Two-tab icon-first pixel creator with **full human diversity** (4 ages/builds: child, youth, adult, elder; 3 winter silhouettes: coat, long coat, puffer; 6 skin tones; 10 hairstyles/textures including short, bob, long, ponytail, bun, afro, braids, curly, bald, and hijab in 7 hair colors; 4 facial hair options) **plus 14 adorable animated animals** (Bodega Cat, Subway Rat, Brooklyn Pigeon, Shiba Inu, Park Raccoon, Winter Fox, Giant Panda, Red Panda, Bunny, Bear, Snowy Owl, Mallard Duck, Frog, and Capybara), natural + 8 color tints, 6 scarves, 10 headwear styles (including Santa hat, turban, kippah, beret, ushanka, crown, halo), 8 accessories (glasses, shades, sparkly blush, headphones, backpack, cane, camellia flower), 10 carry props (umbrella, NYC coffee, glowing lantern, NYC pizza, mandarin, sparkler, boba, white chrysanthemum, warm bamboo-leaf zongzi), and a 1-click randomize button.
- **Walk together live (up to 8 players/room) + ambient neighbors:** Click the top-left room badge (`● CODE · N`) to copy a `?room=CODE` invite link. Leave the room field blank to auto-join an active walk. Even when walking solo with no other live players online, a diverse group of human neighbors and animal companions walks alongside Jacky through every scene so he never walks home alone.
- **Shareable scene postcards (`📷` / `P`):** Capture a clean, HUD-free `1920×1080` crisp pixel-art PNG postcard from any scene (via native share sheet on supported mobile browsers or instant PNG download on desktop).
- **Visual-first gestures:** Press `1`–`4` (or tap the icon bar) to float pixel-art gestures (heart, sparkle, steaming noodle bowl, warm lantern) above your character, and `U` to toggle your umbrella outdoors.
- **Past walkers ledger (`/api/ledger`):** Completed walks persist in `server/data/walkers.json` (or `$DATA_DIR/walkers.json` when hosted with a persistent volume).

### Deploy to GitHub & host live

- **GitHub + CI/Pages:** Includes `.gitignore`, `LICENSE`, `CONTRIBUTING.md`, `.github/workflows/ci.yml` (typecheck + build on PRs), and `.github/workflows/pages.yml` (static GitHub Pages deploy with optional `VITE_API_URL` / `VITE_WS_URL` repo variables).
- **Live multiplayer hosting (WebSockets + `/api/ledger`):** Ready for **Render** (`render.yaml`), **Fly.io** (`fly.toml` + `Dockerfile` + persistent `/data` volume), **Railway**, or **Google Cloud Run** (`Dockerfile`). All bind `0.0.0.0:$PORT` automatically.

## Controls

| Input | Action |
| --- | --- |
| `WASD` / Arrow keys | Walk (held keys = live direction; release to stop). Jacky slides along walls and steers round corners, so the whole route is playable from the keyboard alone |
| Click / tap the floor | Walk there (a new tap updates the path). Tapping an object walks to it and uses it |
| Click / tap Jacky | Stop immediately |
| `E` / `Space`, or the action pill (≥44×44 px) | Context action: Return mandarin, Make room, Crosswalk, Brush snow, Pet, Return (Santa hat), Hold/Release door, Light, Wave goodbye |
| `1` / `2` / `3` / `4` | Quiet companion gestures (`Nod`, `Wave`, `Cold night`, `Safe home`) |
| `U` | Toggle umbrella (when carrying an umbrella outdoors) |
| `P` / 📷 | Save or share a clean `1920×1080` postcard PNG of the current scene |
| Hold `E` / pill on the door | Holds the outer door open (or set **Door Control → Tap to toggle**) |
| `Escape` / ⏸ | Pause menu (the game also pauses when the tab is hidden) |

The **Pause menu** has the family message (给你留了一碗面。 / We saved you a bowl.), Language (EN / 简体中文), Captions, Reduced Motion, Door Control (Hold to keep open / Tap to toggle), Sound, Invite link, and Replay. Every control has a visible focus ring, focus is trapped in modals, and touch users see touch-worded hints with no keyboard line. The game respects `prefers-reduced-motion`: snow freezes sparse, steam stops, and the dedication appears without a fade.

## Route

1. **Subway platform**: the title dissolves into the platform as the train departs. A traveler fixing a suitcase blocks the narrow lane for about 4.5 s; walk around through the wider gap or wait. A phone notification shows the family message. Leave by the stairs (`Exit`).
2. **Street**: take the sheltered dry lane under the bodega awning, or the snowy curb lane, which leaves footprints and dusts snow on Jacky's coat (the snow stays on his coat until the apartment). As he passes a corner steamed rice-roll (`肠粉`) cart with a green permit slip, its warm bulb flickers on with gentle steam; near the corner store he nods and hands a warm bamboo-leaf *zongzi* to a night-shift neighbor. There is also an optional `Pet` for the bodega cat. At the crosswalk, wait for the WAIT → WALK signal (it shows an icon and text); cars ease to a stop behind the crosswalk.
3. **SantaCon block (`last_block`)**: a snowy brownstone sidewalk under warm lamp pools and string lights. Six SantaCon neighbors stand loosely by a stoop. As Jacky approaches they step toward the building line and leave him a clear lane, and two of them walk beside him at his pace for a short stretch, then stop at their own stoop. A Santa has dropped his hat: `Return` / `还帽` is optional, puts it back on his head, and gets a quiet 谢谢。 / Thanks. Once clear of the crowd on the quiet snowy stretch, Jacky hums softly to himself. Coat snow and the mandarin bag carry through.
4. **Building entrance**: `Hold` the outer door for the neighbor carrying shopping bags. The door never closes on anyone, and a neighbor who isn't helped opens it themselves. The neighbor says 谢谢。 / Thanks. on the same bilingual plaque. `Light` warms the vestibule, then companions say goodbye at the stoop as he goes through the inner door (a warm dissolve).
5. **Apartment** (the `iso_apartment.png` walk-up cutaway, framed at 3× at 1280×800): the door opens from inside before Jacky's key reach completes. After a short hold, the family greets him with 回来啦。 / You're home. The child turns the slippers toward him, and the adult takes the mandarin bag and sets it on the spare chair, so no chair at the table is ever empty. Subtle domestic details rest inside (a celadon cup holding a bundle of chopsticks on the counter, a child's drawing and folded ticket stub on the fridge), while warm amber neighbor windows glow across the surrounding snowy buildings during dinner. The snow is brushed off his coat. Then `Hang` the coat, put on `Slippers` (the outside goes muffled), `Pull` the chair and `Sit`. The bowl slides closer and someone says 趁热吃。 / Eat while it's hot. Jacky leans in for the first mouthful and his shoulders drop. The family keep eating and listening on their own rhythms. About 4.5 s after the first mouthful, the dedication fades in as a lower-third inside the frame (the canvas never moves), then Replay. The dinner continues with no time limit.

## Look, motion and sound (what the polish pass added)

- **Light and colour** (`src/art/fx/*`): a per-scene grade (cold exterior from hue rather than darkness, warm interiors), stepped and dithered lamp pools and cones, steady lamp halos, window spill, and the vestibule pool tied to the Light switch.
- **Atmosphere**: 3-layer snow that never falls inside an interior, breath outdoors (none in the warm subway; faster when he's tired), and dithered steam on the bowls and pot.
- **Grounding**: one shadow direction per scene for every character.
- **Transitions**: a 16-step Bayer dissolve through the scene's own darkest colour (never pure black), and a warm dissolve for coming home. All are deterministic and seeded, with no `getImageData` in play.
- **Animation**: NPC frame sheets (`public/assets/pixel/anim_*.png` + `anim_manifest.json`) for idle and blink, walk, and the seated family's eat and listen, each falling back to the still. Jacky eases in and out of walking, his footsteps land on contact frames, and his posture runs from tense to settled across the route.
- **Sound** (`src/audio/soundEngine.ts`):
  - No music. Every sound is diegetic: train, wind, snow, latch, radiator, fridge hum, simmer, an unintelligible family murmur, ceramic and chopsticks.
  - Master bus: DC high-pass → pause duck → compressor → soft clip with a −1 dBTP ceiling.
  - Per-scene ambience beds crossfade across transitions. Generated impulse responses give the platform, street, block, vestibule and kitchen their own spaces (RT60 1.67/0.83/0.93/0.68/0.29 s), and the door openness drives the outdoor muffle.
  - The offline harness is in `src/audio/harness/` (`all.sh <outdir>`). Measured full-route render: −17.5 LUFS, 0 NaN, 0 clipped samples.
- **UI**:
  - A bilingual title lockup in a bundled Noto Serif SC subset, a loading state with a progress bar, and ink-lacquer buttons that match the dialogue plaque (Chinese line on top, English beneath, no divider).
  - A bilingual notification-style family message.
  - Favicons, Open Graph and Twitter meta, and `og-image.png` (a dinner still from capture shot 6, no UI).

## Horizontal montage (8.50 s, 1920×1080)

Capture mode uses the same simulation and renderer as normal play, driven by scripted input. It hides all DOM UI and stops the rAF loop. Only the game world is drawn: no tap rings, focus outlines, action pills, HUD, captions, hints, notifications, or title or end cards.

```
http://127.0.0.1:4173/?capture=1&shot=1..6
window.__theWayHome.stepFrame(1/30)   // advance exactly one 30 fps frame and render
```

| Shot | Frames | Time | Scale (device px per world px) | Content |
| --- | --- | --- | --- | --- |
| 1 | 36 | 0.00–1.20 s | 3× (full world) | Subway platform: Jacky with the mandarin bag as the train departs |
| 2 | 36 | 1.20–2.40 s | 3× | Snowy street: curb-lane footprints, coat snow, lamp pools, the bodega and cat, a cab waiting behind the crosswalk |
| 3 | 42 | 2.40–3.80 s | 3× | SantaCon block: the neighbors step aside and two walk a stretch beside him |
| 4 | 30 | 3.80–4.80 s | 6× (2× punch-in on the door) | Building entrance: Jacky holds the outer door as the neighbor walks into the warm vestibule |
| 5 | 30 | 4.80–5.80 s | 6× (doorway) | Apartment doorway: 回来啦。 beat, slippers, the adult taking the bag (no text is drawn) |
| 6 | 81 | 5.80–8.50 s | 6× (table) | Family dinner: the bowl slides closer, chopsticks, he blows on it, first mouthful, shoulders relax; the bag on the spare chair |

Pipeline:

```bash
node tools/montage/capture.mjs <outdir> 1,2,3,4,5,6 http://127.0.0.1:4173/ 36,36,42,30,30,81   # PNG per frame, <outdir>/all/0000..0254.png
src/audio/harness/all.sh <dir> --montage-only                                                  # soundtrack from the game's own SoundEngine
bash tools/montage/encode.sh <outdir>/all <montage.wav> exports/<new>.mp4 255                      # refuses to overwrite unless FORCE=1
python3 tools/montage/sheet.py <frames> <out.png> [keyframes]          # 6-panel contact sheet
python3 tools/montage/sheet.py <frames> <out.png> --fml 36,36,42,30,30,81   # first/mid/last of every shot
```

- `capture.mjs`: Playwright (`playwright-core` + Chrome, `1920×1080` @ `deviceScaleFactor: 1`) screenshots every frame of each shot and records any visible DOM element and console/page/HTTP error.
- The soundtrack is rendered by the game's `SoundEngine` in an `OfflineAudioContext`, from the sound calls the engine makes while stepping each shot. `tools/montage/foley.py` only measures, splices the six shots at the cuts with 20 ms equal-power splices, and sets loudness. Nothing is synthesized separately.
- `encode.sh`: H.264 High, CRF 16, BT.709 matrix and tags, AAC 192k, faststart. It prints ffprobe, a counted-frame check, scene cuts, and EBU R128 loudness.

**Current export:** `exports/the_way_home_horizontal_1920x1080_polished.mp4` (frozen build plus the 06:34 UTC pot-steam fix, which changes only shots 5–6) with `exports/montage_horizontal_polished_contact_sheet.png`. ffprobe facts:
- Video: h264 High, level 5.0, yuv420p (tv range, BT.709 primaries, transfer and matrix), 1920×1080, 30/1 fps, 255 frames counted.
- Audio: AAC LC, 48 kHz stereo, 192 kb/s.
- Container: 8.500 s, 3,770,856 B, moov before mdat.
- Loudness: −16.0 LUFS integrated, −2.8 dBTP.
- Cuts at 1.2/2.4/3.8/4.8/5.8 s (all 5 detected by scdet).
- Zero UI: first, middle and last frame of every shot checked by eye; the capture found no visible DOM element in any shot.

The earlier exports `exports/the_way_home_horizontal_1920x1080.mp4` (pre-polish, numpy foley) and `exports/the_way_home_montage_1080x1920.mp4` (vertical) are kept unchanged for reference.

## QA

`tools/qa/suite.mjs` is the regression suite (Playwright, Node 22, `/usr/share/nodejs/playwright-core`, `/usr/bin/google-chrome`). It runs against any served build:

```bash
node tools/qa/suite.mjs http://127.0.0.1:4173/ /tmp/qa --dist=dist --santaBase=16.0   # all runs; --only=kb,touch,... to pick
```

| Run | What it covers |
| --- | --- |
| `kb` | Desktop 1280×800, **keyboard only**. Tab/Enter on menus, arrows/WASD, E/Space, hold E on the door, title → dinner → Replay. A step only counts as reached if Jacky gets stuck at most once on the way (stuck = 1.5 s with keys held and no progress); there is no tap fallback. Also covers pause by Escape, footprints and coat snow, the cat, WAIT → WALK, the optional hat with its 谢谢。 / Thanks. plaque, no SantaCon parade state, door hold and neighbor, Light, greeting, bag and snow, Hang/Slippers/Pull/Sit, dinner, the canvas rect unchanged by the dedication, and Replay resetting the bag, coat snow and seat |
| `touch` | Mobile 390×844 @3, **touch only**. 中文 on the title, Tap-to-toggle door mode in the pause menu, tap-to-walk (taps clamped to the visible canvas), tap Jacky to stop, the action pill or tapping the object, door latch and release, 回来啦。 and 趁热吃。 plaques, canvas rect stable, Replay ≥44 px, Replay reset |
| `lang` | EN ↔ 中文: title, `<html lang>`, HUD label, pause menu, and the plaque layout (Chinese above, English beneath, centred) |
| `captions` | Plaque shown, hidden and restored on the same line, from the menu and the HUD CC button |
| `motion` | `prefers-reduced-motion` honoured at load, and the menu toggle |
| `door` | Hold mode (key hold, pill press-and-hold), toggle mode (latch and release), and an unhelped neighbor still gets through |
| `pause` | Escape and ⏸ freeze simulation time and ignore movement, Resume, auto-pause when the tab is hidden |
| `santacon` | Keyboard crossing of the block without the hat, within ±2 s of the baseline's 16.0 s |
| `scale` | Integer `deviceScale` in every scene at 1280×800, 1366×768, 1920×1080, 390×844@3 and 360×640@2, and in capture shots 1–6 |
| `determinism` | Montage shots 2 and 6 captured twice give identical PNG md5s frame by frame |
| `flash` | Mean relative luminance per 30 fps frame across every transition, with no more than 3 swings of 10% or more in any second and no all-black frame. Title → subway is sampled from real-time page screenshots |
| `perf` | Per scene, 10 s real time: rAF deltas and engine `update()+render()` CPU ms |
| every run | 0 console errors, page errors, HTTP ≥400 and failed requests |

**Last run on the frozen build (:4173):** 147 pass / 0 fail.
- `kb` 51/51: every navigation step read "keyboard" with 0 stalls. The baseline needed 2 stalls at the vestibule pillar and 16 at the dinner chair.
- `touch` 37/37, `lang` 8/8, `captions` 6/6, `motion` 3/3, `door` 9/9, `pause` 7/7.
- `santacon` 3/3: crossing 16.8 s vs 16.0 s.
- `scale` 11/11, `determinism` 2/2, `flash` 6/6 (largest per-frame mean-luminance step 0.027).
- `perf` 4/4: engine CPU mean 1.9–3.2 ms, p95 ≤5.0 ms per scene in headless software raster. rAF deltas are pinned at 16.7 ms in headless Chrome, so they say nothing about real devices.
- 0 errors in every run.

Before/after harness:

```bash
node tools/qa/compare.mjs baseline http://127.0.0.1:4399/ /tmp/compare   # stills, walk/stop sequences, exit transitions, montage samples
node tools/qa/compare.mjs current  http://127.0.0.1:4173/ /tmp/compare
python3 tools/qa/compare_sheet.py /tmp/compare <sheetdir>                   # baseline-over-current sheets per viewport and scene
```

`tools/montage/play.mjs` is the pre-polish desktop playthrough. It still expects the old SantaCon escort and has been superseded by `tools/qa/suite.mjs`.

Not covered: real GPUs and phones, Safari/iOS and Windows font rendering, and anything by ear (nobody on this pass could listen; audio is verified by measurement only).

**dist size:** 3,347 KiB in 65 files, down from 3,988.5 KiB in 62 files before the pass. js+css+html gzip is 62.9 KiB (was 49.8); the font subset adds 48.8 KiB. Unused art was moved to `assets_archive/` and no longer ships.

Debug helpers: `?debug=1` exposes `window.__engine`; `?debug=geom` draws the walkable mask.

## Structure

- `server/index.mjs`, `server/wsServer.mjs`, `server/roomManager.mjs`, `server/ledgerStore.mjs`: zero-dependency Node.js HTTP + RFC 6455 WebSocket server, 20 Hz authoritative room simulation, and persistent `server/data/walkers.json` community ledger.
- `src/art/humanSprites.ts`, `src/art/animalGrid.ts`, `src/art/animalsSetA.ts`, `src/art/animalsSetB.ts`, `src/art/animalSprites.ts`, `src/art/avatarRenderer.ts`, `src/art/tributeDetails.ts`, `src/net/mpClient.ts`: modular diverse human and 14 chibi-cute animal sprite renderers, wardrobe & carry props, quiet tribute scene details, live registration preview renderer, and WebSocket client with local companion fallback.
- `index.html`, `src/styles.css`, `src/main.ts`: title and loading state, registration studio, HUD + room invite badge + postcard snapshot button, quiet gesture bar, pause dialog, dialogue plaque, notification, dedication + ledger lower-third, action pill, keyboard/pointer/touch routing, capture mode, and the `window.__theWayHome` automation API.
- `src/engine/gameEngine.ts`, `src/engine/types.ts`: the direct-control engine. It covers walkable lanes, wall-sliding collision and nav pathing, context actions, the 5 scenes, NPC animation, and 6 deterministic 16:9 capture shots.
- `src/engine/assetLoader.ts`: pixel asset, frame-sheet and layout manifest loading (`anim_manifest.json`, `apartment_layout.json`, `building_layout.json`) with load progress.
- `src/art/pixelHelpers.ts` + `src/art/fx/*`: grade, light, snow, breath, steam, shadows, transitions; `src/art/fxlab.html` is a dev-only lab (not in `dist/`).
- `src/audio/soundEngine.ts`: procedural Web Audio ambience, spaces and foley; `src/audio/harness/`: the offline render and measurement harness.
- `src/i18n/strings.ts`: English and Simplified Chinese strings, rendered live (no text is baked into the art).
- `public/assets/pixel/`: `640×360` isometric scenes (`iso_*.png`), occlusion layers (`occ_*.png`), sprites, frame sheets and props. `public/fonts/`: the Noto Serif SC subset and `OFL.txt`.
- `assets_archive/pixel/`: 16 retired images, kept but no longer shipped.
- `tools/montage/`, `tools/qa/`, `tools/fonts/` (`subset.sh`, `glyphs.mjs`: rebuild the font subset from `strings.ts`).

## Credits & attribution

- **Dedication:** an imagined homecoming, dedicated to Jacky Liang. May everyone make it home safely.
- **Quote:** “What is a game? It’s tomorrow, and tomorrow, and tomorrow.” (Gabrielle Zevin, *Tomorrow, and Tomorrow, and Tomorrow*). See [Gabrielle Zevin's guest post](https://www.barnesandnoble.com/blog/gabrielle-zevin-guest-post-on-tomorrow-and-tomorrow-and-tomorrow/).
- **Further reading:** [Right To Be, Bystander Intervention Training](https://righttobe.org/guides/bystander-intervention-training/).
- **Pixel art:** the scenes, occlusion layers, character sprites, and props were generated for this project with Nano Banana, then chroma-key extracted and cleaned up by hand. The animation frames are hand-edited pixel derivatives of those sprites. The pipeline was inspired by @Cayden970207's isometric pixel-art workflow ([nb3-pixel-character-craft](https://github.com/Cayden970207/nb3-pixel-character-craft): CC0-1.0 style starters and MIT extraction tools). The game uses no third-party copyrighted art, no baked-in text, and no external CDNs.
- **Font:** Noto Serif SC (Google), SIL Open Font License 1.1, subset to the display strings. The licence ships as `public/fonts/OFL.txt`.
- **Audio:** original real-time Web Audio synthesis, in the game and, rendered offline, in the montage. No samples or voice synthesis.
