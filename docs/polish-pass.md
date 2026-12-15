# Polish pass: direction, punch list, decisions

Owner: polish-director. Every owner reports against this file. Baseline is `/tmp/hfd-baseline/dist`; the audit frames are in `/tmp/hfd-polish-director/`.

## 1. Emotional direction (one page)

**The promise is "someone has saved him a place."** The recurring image is *making room*: a gap on the platform, neighbours stepping aside on a narrow sidewalk, a held door, a chair already pulled out, a bowl pushed a little closer. The player should feel expected, never pitied.

**The poignancy comes from restraint.** Nothing in the game refers to, foreshadows or symbolises loss: no empty-chair imagery, no lingering on the dedication, no slow-motion, no swelling music, no fade to white. The game is about an ordinary evening that goes right. The weight comes from how ordinary it is, and from the player knowing the dedication. We trust that. We never underline it.

How we get it:
- **Posture.** Jacky starts tired (slightly forward, slower breath, bag pulling one arm down). He straightens a little indoors and settles completely at the table (shoulders drop, he leans toward the bowl). The arc is visible but small, one or two pixels, the way a person actually changes.
- **Light.** Cold, wide, public spaces become a close, warm room. Outside, the light is pools: lamps, shop windows, the vestibule bulb. Inside, the light is one pendant over the table. Warmth is earned by contrast, not by saturation.
- **Sound.** Every sound is diegetic, with no score. The city is a wide bed that thins as we go: train, wind, snow, the street through an open door. Then the door closes and the room is close: radiator, simmer, ceramic, chopsticks, a low murmur. Silence and room tone are the music.
- **Time.** Unhurried beats at the threshold and the table: the door opens before he finds his keys, a breath before the line, a held moment after the first mouthful. Dinner never ends and never prompts. The player leaves when they choose.
- **Specific domestic detail.** Slippers already turned to face him, his coat on its own hook, the mandarins from the opening on the table, the window still snowing behind the steam. One true detail beats five decorative ones.

**SantaCon block.** This is texture, not a second story. A few neighbours in cheap Santa gear are out on a narrow, snowy sidewalk. As Jacky approaches, they shift to make room on the pavement, the same gesture as the platform and the door. Two of them happen to be heading the same way and walk a stretch beside him at his pace, then turn off at their stoop. If he returns the dropped hat, the owner says "Thanks." / "谢谢。" and puts it back on, and that's it. **No cheering, no escort formation, no wave-off, no crowd choreography.** The city is not performing for him. People are just making room.

**Beat changes (at most five; none adds lines, scenes or a different ending).**
1. **SantaCon:** replace the 9-Santa cheer, escort and farewell with *making room*. The group parts on the sidewalk, two walk a stretch at his pace and peel off at a stoop, and the hat return is optional and acknowledged with "Thanks." only. (engine-polish, art-polish, audio-polish: `playSantaCheer` is removed from the route.)
2. **Threshold:** the door opens *before* the key reach completes (already specified), followed by a ~0.6 s held breath before 回来啦。. The adult takes the bag and the child turns the slippers to face him. No rush.
3. **His place, then no empty place.** Before he sits, the pulled-out chair is his. After he sits, no chair at the table stands empty and angled toward the camera. The fourth chair is tucked in, with the mandarin bag set on it. An empty chair at a dinner table is a memorial image; we must not make it, even by accident.
4. **First mouthful:** after 趁热吃。, Jacky leans in, takes the first mouthful, and his shoulders drop. The family's idle loops resume (eating, listening, a hand moving a bowl). Hold. The dedication arrives quietly, without moving or resizing the game.
5. **Arrival in sound:** remove the door chord and the dinner pad. The arrival is marked by the street muffling as the door closes, and by room tone.

Anything beyond these (new lines, new scenes, a changed ending) goes to the coordinator as a question for the user and is not built.

## 2. Audit of the baseline (what reads as amateur)

Method (05:23–05:35): `tools/montage/play.mjs` run against the baseline on :4306 with a CDP screencast attached (7,690 frames plus a per-frame scene log in `/tmp/hfd-polish-director/desk/`); `capture.mjs` for all 6 shots (`/tmp/hfd-polish-director/cap/`); 390×844@3 touch stills (`/tmp/hfd-polish-director/mob/`). Contact sheets: `/tmp/hfd-polish-director/sheet_*.png` and `capsheet_*.png`. Audio is judged from the code only; nobody can listen.

**Story and beats**
- SantaCon: 9 Santas cheer, escort Jacky in formation, and wave him off. This is the "whole city performing" that spec §5 asks us to remove.
- Dinner: the front-left chair stays empty and angled at the camera after he sits (`cap/shot6/0080.png`). An empty chair at a family table is a memorial image.
- The dedication bar resizes the layout: the canvas jumps 17 px when it appears (`desk_19` → `desk_20`). The emotional landing is literally jolted.

**Motion and timing**
- Title → subway is a hard pop (screencast frames 38→40). Every scene change is the same 0.45 s linear fade to flat navy, a full dark frame, then a 0.45 s fade up: generic, and it reads as "loading".
- Only Jacky animates. Every NPC is a still sprite, so the family at the table is frozen, and the Santas slide while "escorting".
- Jacky's walk is acceptable (4-frame sheet), but there is no idle life (breath or blink) and no posture arc.

**Framing**
- The apartment room fills ~25% of the frame at 1280×800; the rest is rooftop and brick. The intimacy the whole route builds to is shown from far away. Montage shots 4 (door) and 5 (greeting) are too wide to read a hand, a face or a held door at phone size.
- `crispScale()` can return a non-integer scale on unusual viewports (the fallback branch), which breaks the integer-scaling rule.

**Light and colour**
- Flat lighting: lamps are drawn sprites with no floor pools, there is no grade difference between the cold exterior and the warm interior beyond the art itself, and the snow falls in front of interiors (apartment cutaway).
- Shadows and light direction are inconsistent between sprites.

**Typography and UI**
- The title is a generic glass card with an emoji-like bowl, a glossy gradient "Start" pill and an orphaned "Liang.". There is no Chinese title in the lockup.
- The family message is a third visual style (neither plaque nor UI). The neighbour "Thanks." plaque is single-language, while the family lines are zh-over-en.
- Pause shows keyboard hints ("Esc") to touch users. The CJK serif falls back to sans on Linux (no Noto Serif CJK installed).

**Art**
- The suitcase reads as a grey box. There is a white X-shaped artifact on the apartment door mat.
- Fundamental, not fixable this pass: the generated art has soft, anti-aliased edges and no consistent pixel grid, so it is "pixel-styled" rather than pixel art.

**Sound (from the code)**
- Felt-piano notes in every scene, a C-major pad at dinner and a chord on the apartment door: music tells the player what to feel.
- `playSantaCheer`, `playCarBrake` (a startle sound) and `playRatSqueak` are present.
- A single DynamicsCompressor is used as the limiter, with no loudness target and no per-space reverb.

## 3. Research notes and sources

**Limitation:** I had a web-search tool that returns AI-generated summaries with redirect links. I did **not** open or read the primary sources (GDC talks, interviews), so nothing below is quoted. These are working principles, checked against our audit, and the attributions are "as summarised", not citations.

- **Florence** (Ken Wong, GDC 2019 "Letting Go: A Florence Postmortem", as summarised): mechanics as emotional metaphor; mundane, repeated actions carry a relationship; cut what doesn't serve the feeling. *Applied:* make room / hold / pull the chair are the mechanics, and the SantaCon spectacle is cut back.
- **Unpacking** (Witch Beam, Wren Brier / Tim Dawson GDC talks, as summarised): story through objects the player handles; reappearing objects show continuity. *Applied:* the mandarin bag from the platform lands on the spare chair, the coat goes on its own hook, and the slippers are turned toward him.
- **Venba** (Visai Games, Abhi interviews, as summarised): food as a love language; concise, restrained pacing. *Applied:* 趁热吃。 and the bowl pushed closer carry the ending; no extra lines.
- **A Short Hike** (Adam Robinson-Yu, GDC "Crafting a Tiny Open World", as summarised): low resolution leaves room for imagination; keep scope small.
- **Before Your Eyes** (GoodbyeWorld, as summarised): the player's own act of lingering creates the emotion. *Applied:* dinner never ends or prompts; the player chooses when to leave.
- **Pixel animation** (Saint11 / MortMort tutorials, as summarised): pose-to-pose at low frame counts; anchor the feet (no sliding); idle breath by compressing the torso 1 px, not bobbing the whole sprite.
- **Accessibility** (gameaccessibilityguidelines.com and Xbox guidelines, as summarised): captions with a background, no more than 3 flashes per second, a reduced-motion option, separate volume controls (out of scope this pass, noted).
- **Loudness** (as summarised from audio-engineering sites): web games −16 to −18 LUFS integrated, online video −14 to −16 LUFS, true peak ≤ −1 dBTP. *Applied:* game −18…−16 LUFS, montage −16 LUFS.
- **Tributes to real people** (search summary from one commercial source, weak): seek family consent, avoid using the tragedy as a device, stylise rather than replicate, no monetisation. *Applied:* our rule set already forbids tragedy hints. Family consent and distribution are open questions for the user.

## 4. Punch list and status

Posted on the board at 05:37: engine-polish #55, fx-dev #56, art-polish #57, ui-polish #58, audio-polish #59, qa-video #60. Status updates are added below at review.

- **art-polish** round 1 (#70, #73), accepted on asset evidence at 05:46. Done: seated and standing family loops, 4 walkers, bag-on-chair and peeled-mandarin anchors, boots sprite, outline darkening (0 semi-transparent px), Jacky's walk re-grounded (feet had floated 1–4 px on 22 of 32 frames), suitcase, slippers along the iso axis, 16 unused assets archived (public/ 4.03 → 3.15 MB). Kept: the child at 79% of Jacky's height (resampling would break pixels). Pending: in-game check after engine integration.
- Decision 05:36: for the empty chair, the bag sits on the existing chair (the adult sets it down at the greeting). No backdrop repaint.
- **fx-dev**, rounds 1–2 (#74, #79), accepted 05:50 on lab evidence. Round 1 was sent back because the exterior was 15–20 luma levels darker, the pools were weaker than the baseline cone, and the halo showed a ring edge. Round 2: street luma −6.0, last_block −7.8; pool-centre luma corner 206→235, last_block 145→219; R−B street 7.3→−2.7. Transitions: 16-step Bayer dissolve, min luma 0.052, never black, 1 swing per 0.9 s. fx cost mean 0.5–1.6 ms/frame, with p95 up to 3.7 ms on a box at load average 16–19 (noisy). Pending: in-game stills and the shot-2 md5 after engine integration.
- **qa-video** baseline suite (#78): 134 pass / 10 fail, each failure a "before" for a punch item (keyboard: light_switch 2 stalls, sit 16 stalls; SantaCon flags true, crossing 16.0 s; hat "Thanks." English only; dedication moves the canvas 81→64 px). Current tree at 05:48 (#85): 144 pass / 2 fail (light_switch 2 stalls, plus a harness NBSP bug).
- **ui-polish** round 1 (#82), accepted 05:53 with 2 fixes: the hint ghosting through Pause, and the dedication lower-third clearing faces and the table after the apartment punch-in. Done: the canvas no longer moves (measured), a bilingual lockup in Noto Serif SC (50 KB, OFL shipped), ink-lacquer buttons, a bilingual phone notification, a bilingual neighbour plaque, a loader, touch-aware hints, setPaused, meta/OG/favicons, and a11y 46/48 (the 2 fails are the harness).
- **audio-polish** round 1 (#90), accepted 06:03. Full route −17.56 LUFS-I, TP −2.77 dBTP, 0 NaN, 0 clipped, DC 2.8e-6. RT60s: platform 1.67 s, street 0.83, block 0.93, vestibule 0.68, kitchen 0.29. Music, door chord and cheer removed; brake softened; rat squeak −33 dBFS. I verified the provisional montage WAV independently with ffmpeg ebur128/astats: −16.0 LUFS, TP −2.3, LRA 3.6, DC −8e-6. Open question for the user: recorded room tone and ceramic one-shots.
- **engine-polish** P0.1 keyboard (#89): qa suite kb 51/0 on :4301, light_switch 0 stalls, chair 1 (≤1 bar).
- **engine-polish** round 1 (#86), reviewed 06:00 against my own captures from :4301 (`/tmp/hfd-polish-director/peek2_sheet.png`).
- **engine-polish** round 2 (#103), accepted 06:09. SantaCon lane: the nearest lane Santa is 26.1 px off his line, the nearest walker 31.8 px, and they yield before he arrives (231-frame check). Limit: the sidewalk is ~38 px across, so a building-side Santa can sit briefly behind his upper body (depth-sorted, never in front). Reflection streaks removed; table pool .4; bowl steam density 1 / alpha .5. My item (4), "flakes on the back wall", was my error: the specks were static pixels baked into iso_apartment.png. art-polish repainted those 23 px (#99).
- **art-polish** final (#95, #99), accepted 06:05: in-game check plus the wall-speck edit.
- **ui-polish** round 2 (#97), accepted 06:04.
- **CODE FREEZE** at 06:09. qa-video runs the full regression and the montage.
- 06:10 freeze exception, audio only: the buses are pinned to 2 channels (a real click when a bus switched from mono to stereo). Verified with 0 click hits; the full route moved −17.56 → −17.48 LUFS.
- **qa-video** final (#114): suite **147 pass / 0 fail** on the frozen shared dist (baseline 134/10). MP4 `exports/the_way_home_horizontal_1920x1080_polished.mp4`: h264 High 1920×1080, 30 fps, 255 frames, AAC 48 kHz stereo, 8.500 s, −16.0 LUFS, −2.8 dBTP. I re-ran ffprobe and ebur128 myself and got the same figures. Zero UI checked on the first/mid/last frame of every shot.

## 6. Final summary

**Scene by scene**
- *Title:* a bilingual lockup (回家的路 / THE WAY HOME) in bundled Noto Serif SC (OFL, 50 KB), the pixel bowl with stepped steam, ink-lacquer buttons, an unblurred street backdrop, a loader with no unstyled flash, and a 0.7 s dither dissolve into the subway (it was a hard cut).
- *Subway:* the cold grade, consistent shadows, and the family message as a bilingual phone notification. The suitcase reads as luggage. Jacky's walk is re-grounded (his feet had floated 1–4 px) and footsteps land on contact frames.
- *Street:* hue-cold rather than darker, stepped lamp pools as the main light, window spill, 3-layer snow, breath, and cars easing to a stop (no brake squeal).
- *SantaCon block:* 9 cheering Santas in an escort formation become 6 neighbours who step aside to leave him a lane, with two who walk a stretch at his pace and turn off at their stoop. The hat return is optional and gets "谢谢。/ Thanks.".
- *Building:* a cold stoop against the warm vestibule (warmth follows the light switch), the door audibly opening onto the street and shutting with a latch, a bilingual neighbour plaque, and keyboard steering fixed at the pillar.
- *Apartment:* the camera is 3× on the room (it was ~25% of the frame, now 66.7%). The door opens before the keys; a beat, then 回来啦。; the slippers are turned toward him; the bag goes onto the spare chair, so no chair is left empty. Family idle/eat/listen loops, the first mouthful with shoulders dropping, the pendant pool, dithered steam. No music: room tone (fridge, radiator, simmer, murmur), ceramic and chopsticks. The dedication fades in as a lower-third without moving the game.
- *Montage:* shots 4–6 punched in at 2× so the hand, the faces and the bowl read at phone size. The audio comes from the game's own SoundEngine at −16 LUFS.

**Dropped or not verified**
- Not verified: real GPU or phone performance, Safari/iOS and Windows rendering, and anything by ear (all audio is by measurement).
- Known, not fixed: the generated art has soft edges with no consistent pixel grid. In the shot 6 punch-in, the pot steam above the stove reads as small stacked "×" marks (frame 254, about x 930, y 60–110); found after freeze, then fixed at 06:33 (see open question 4 below). The child is 79% of Jacky's height (kept, to avoid resampling). On the ~38 px sidewalk, a Santa can briefly overlap behind Jacky's upper body. There are no separate volume sliders (accessibility guidance), out of scope.
- `tools/montage/play.mjs` is pre-polish (it expects the escort) and is superseded by `tools/qa/suite.mjs`.

**Open questions for the user**
1. Audio: is procedural synthesis acceptable, or should we license a quiet, unintelligible 2–3 person kitchen room tone plus bowl and chopstick one-shots? (audio-polish's report has the specifics.)
2. Tribute: has the Liang family been told about the game, or seen it? Is it distributed free, with no monetisation? (We can't answer these; they're the usual expectations for a tribute to a real person.)
3. og:image is a relative URL. Give us the hosting URL if link previews matter.
4. ~~Fix the pot-steam "×" artifact in a follow-up?~~ Fixed at 06:33 under a coordinator-authorised exception: the one drawSteam call in gameEngine.ts is now width 3, height 16, density 1, alpha .45. Recaptured shots 5–6, with shots 1–4 md5-identical. New MP4 md5 2007438e…, 255 frames, 8.500 s; I verified the 4× crops at frames 180/220/254 (the lattice is gone).

**Before/after evidence:** `before_after_montage_shots.png` and `before_after_gameplay_1280x800.png` (captured during verification). Accepted: keyboard steering (sit 16→0 stalls), bag on chair, title dissolve, apartment at 3× (room 66.7% of frame), shots 4–6 at 2×, fx integrated, family loops, threshold timing, integer scale, no brake. Sent back: Jacky is engulfed by the SantaCon cluster (needs a ≥24 px lane, earlier trigger, walkers ≥14 px away); the "≡" reflection glitch in last_block; the table pool blowing out; flakes on the interior back wall.

## 5. Decisions log

- 05:25 Music: none in game (all diegetic). `MUSIC='none'` constant kept. The door chord and dinner pad are removed. A sparse pad under the dedication card is optional, decided at review.
- 05:28 Font: Noto Serif SC subset (OFL 1.1) approved for display type, ≤ 80 KB woff2 total, with OFL.txt shipped and a credit in About.
- 05:28 Transitions: one language, a Bayer dither dissolve through the scene's darkest colour, plus a 'warm' dissolve for building→apartment. No iris wipes. Vignette ≤ ~12%.
