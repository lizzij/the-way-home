# Contributing to The Way Home / 回家的路

Thank you for helping care for this small tribute dedicated to Jacky Liang.

## Tone & creative guardrails

Please keep every contribution aligned with the project's spirit:
- Keep the framing strictly respectful and fictional (*"An imagined homecoming, dedicated to Jacky Liang."*).
- Never depict violence, reenactments of the real incident, fail states, scores, or tragedy reveals.
- Keep UI visual-first and quiet — let pixel art, light, snow, and sound carry the emotion.
- Preserve the minimalist family dinner ending and bilingual ink-lacquer dialogue plaque.

## Local development

Requires Node.js 20+ (Node 22 recommended).

```bash
npm install
npm start            # builds dist/ and runs HTTP + WebSocket server on http://127.0.0.1:4173/
```

For hot-reloading frontend work alongside the live WebSocket server:

```bash
npm run server       # terminal 1: WebSocket + ledger server on :4173
npm run dev          # terminal 2: Vite dev server on :5173 (proxies /ws and /api to :4173)
```

## Great ways to contribute

- **New playable companions & outfits:** Add a species in `src/art/animalsSetA.ts`–`animalsSetC.ts` (or headwear/accessory/carry prop in `src/art/avatarRenderer.ts`), register its ID in `src/engine/types.ts` and `server/ledgerStore.mjs`, and add a tile button in `index.html`.
- **Neighborhood Easter eggs:** Small, gentle background details in `src/engine/gameEngine.ts` (subway, snowy street, SantaCon block, stoop).
- **Accessibility & languages:** Improve screen-reader labels, touch ergonomics, or add additional community translations in `src/i18n/strings.ts`.
- **Audio & soundscape:** Refine procedural Web Audio ambience or foley in `src/audio/soundEngine.ts`.

## Before opening a PR

```bash
npm run typecheck
npm run build
```
