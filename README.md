# The Way Home / 回家的路

> *An imagined homecoming, dedicated to Jacky Liang.*
> *一段想象中的回家之路，谨以此献给 Jacky Liang。*

A cooperative, quiet pixel-art browser game where neighbors walk together on a snowy New York night: off the subway platform, down a Brooklyn street, along a winter brownstone block, up to the front stoop to say goodbye, and then watch through the warm apartment cutaway as a family welcomes him home for a steaming bowl of noodles. There are no fail states, scores, or timers, and the dinner at the end stays open indefinitely.

Built with TypeScript, HTML5 Canvas 2D (2:1 isometric, native `640×360` with integer nearest-neighbor scaling), procedural Web Audio, and a zero-dependency Node.js HTTP + WebSocket server (`server/`). When served statically without `/ws`, the game falls back seamlessly to local companion mode.

---

## Run & build

Requires Node.js 20+.

```bash
npm install
npm start            # builds dist/ and starts HTTP + WebSocket server → http://127.0.0.1:4173/
npm run server       # starts the multiplayer server against an existing dist/
npm run dev          # Vite dev server → http://127.0.0.1:5173/ (proxies /ws and /api to :4173)
npm run typecheck    # tsc --noEmit
npm run build        # tsc --noEmit && vite build → dist/
```

## Features

- **Visual Character & Companion Studio:** Icon-first two-tab pixel creator with diverse human options (4 ages/builds, 3 winter silhouettes, 6 skin tones, 10 hairstyles including hijab in 7 colors, 4 facial hair styles) and **24 animated animal & retro companions** (cat, rat, pigeon, shiba, raccoon, fox, panda, red panda, bunny, bear, owl, duck, frog, capybara, retro robot, boombox bot, snowman, hound, orange songbird, subway octopus, anteater, baby crocodile, spotted cow, and park squirrel), plus coats, scarves, 10 hats, 8 accessories, and 10 carry items (including white chrysanthemum and warm bamboo-leaf zongzi).
- **Walk together live (up to 8 players/room) + ambient neighbors:** Click the top-left room badge (`● CODE · N`) to copy a `?room=CODE` invite link, or leave the room field blank to auto-join an active walk. Even when walking solo, a mix of human neighbors and animal companions walks alongside him through every scene.
- **Shareable `1920×1080` postcards (`📷` / `P`):** Save or share a clean, HUD-free crisp pixel-art PNG postcard of any scene.
- **Quiet visual gestures:** Press `1`–`4` (or tap the icon bar) to float pixel-art gestures above your companion, and `U` to toggle your umbrella outdoors.
- **Bilingual (EN / 简体中文) & accessible:** Full keyboard, mouse, and touch controls, captions toggle, `prefers-reduced-motion` support, and hold-or-toggle door control.

## Controls

| Input | Action |
| --- | --- |
| `WASD` / Arrow keys | Walk |
| Click / tap floor | Walk to spot; tap an object to interact |
| `E` / `Space`, or action pill | Context action (catch mandarin, make room, crosswalk, brush snow, pet cat, return hat, hold door, hall light, wave goodbye) |
| `1`–`4` | Quiet companion gestures |
| `U` | Toggle umbrella (when carrying an umbrella outdoors) |
| `P` / 📷 | Save or share a clean `1920×1080` postcard PNG |
| `Escape` / ⏸ | Pause menu |

## Hosting

Ready for static or full multiplayer hosting:

- **Render:** `render.yaml`
- **Fly.io:** `fly.toml` + `Dockerfile` (with persistent `/data` volume)
- **Docker / Cloud Run / Railway:** `Dockerfile` (binds `0.0.0.0:$PORT`)
- **GitHub Pages (static):** `.github/workflows/pages.yml` (set optional `VITE_API_URL` / `VITE_WS_URL` repo variables to connect to a hosted WebSocket server)

### Server environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` (`0.0.0.0` when `PORT` is set) | Bind address |
| `PORT` | `4173` | HTTP & WebSocket port |
| `DATA_DIR` | `server/data` | Persistent walker ledger directory |
| `CORS_ORIGIN` | `*` | Allowed API/WebSocket origin (set to your site origin in production) |
| `MAX_WS_CONNECTIONS` | `120` | Global concurrent WebSocket cap |
| `MAX_WS_PER_IP` | `8` | Per-IP WebSocket connection cap |
| `MAX_ROOMS` | `60` | Concurrent multiplayer room cap |
| `PERSIST_CUSTOM_NAMES` | `false` | When `false`, global ledger entries store avatars without user-typed names |

## Structure

- `server/`: Zero-dependency Node.js HTTP + RFC 6455 WebSocket server, 20 Hz room simulation, rate limiting, and persistent ledger store.
- `src/art/`: Isometric look layer (`fx/`), modular human and 24 animal/companion sprite renderers, wardrobe & carry props, and quiet neighborhood details.
- `src/audio/soundEngine.ts`: Procedural Web Audio API ambience, room acoustics, and foley.
- `src/engine/`: Direct-control isometric game engine, walkability, scene state machine, and postcard capture.
- `src/i18n/strings.ts`: Live English and Simplified Chinese localization.
- `public/assets/pixel/` & `public/fonts/`: Pixel scenes, sprites, and bundled Noto Serif SC subset (`OFL.txt`).
- `tools/fonts/`: Font subsetting scripts for rebuilding the Noto Serif SC subset.

## License & attribution

- **Code:** [MIT License](LICENSE).
- **Font:** Noto Serif SC, SIL Open Font License 1.1 (`public/fonts/OFL.txt`).
- **Audio:** Original procedural Web Audio synthesis (no external samples or voice synthesis).
