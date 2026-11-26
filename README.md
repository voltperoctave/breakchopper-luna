# BreakChopper for LUNA

By EventField Audio. Chop, rearrange and regenerate breakbeats from a loop in your LUNA session,
in time with the session's tempo, and send the variations back as playlists on a new track. Beta.

## Use

The full guide is in the window: press **Help**. In short:

1. Open **Add Ons > Windows > BreakChopper**.
2. Load a loop: with **Follow LUNA selection** on, click an audio clip in LUNA's timeline. Or drag a file in from Finder, or use **Choose file…**. (Dragging a clip off LUNA's timeline doesn't work: LUNA moves the clip rather than handing it over.)
3. Check **Loop length** (in beats); BreakChopper guesses it from the session's tempo.
4. **Session tempo** is on by default: variations come out at the session's tempo where the clip sits (or at the playhead). Turn it off to type your own BPM.
5. Pick a model, then **Generate**. Click a variation to hear it.
   Every loop you load collects in the **Pool** on the left. Click one to make it the main loop. Tick several and turn on **Mashup** to chop them together: each is stretched to the main loop's tempo first, and variations come out as long as the main loop.
   Click a slice of a variation to edit it (which slice plays, pitch, reverse, repeats, level, mute). Shift-click to select a range: edits apply to all of it, and **Loop this range** makes it the whole variation. Drag a slice onto another slot to copy it there (Alt to swap).
6. In LUNA, click the track and place where you want them. Tick the variations you want and press **Send selected to LUNA**: they go onto that track at the cursor, end to end (onto a new track if no audio track is selected).

Your work saves into the LUNA session and reopens with it. Loops loaded with **Choose file…** aren't kept: the Add On isn't told where those files live.

## Set up (development)

Needs the LUNA Builder SDK 3.1.2 source in `~/Downloads/luna-builder-sdk-main` (run `npm install` there once).

```sh
cd ~/dev/breakchopper-luna
npm install
npm test
npx ua-builder install
```

| File | What it is |
|---|---|
| `src/engine.ts` | BreakChopper's audio engine, copied from the web app (`BreakChopperWeb/app/lib/audio.ts`). |
| `engine.js` | The same engine as a browser script, made by `npm run engine`. Don't edit it. |
| `logic.js` | The LUNA side, no DOM: loading the selected clip, the session tempo, sending to LUNA. |
| `main.js`, `index.html` | The window. |
| `help.js` | The Help window's topics. |

## Licence

Copyright (c) 2026 James Richmond (EventField Audio). All rights reserved. You may use BreakChopper for
LUNA free to make music; the source is published to be read, not reused: see `LICENSE`.
`vendor/luna.global.js` is the LUNA Builder SDK from Universal Audio, under the Apache License 2.0 (see
`vendor/LICENSE` and `vendor/NOTICE`). The fonts in `assets/fonts` (Space Grotesk, IBM Plex Mono) are
under the SIL Open Font License.
