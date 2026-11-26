# BreakChopper for LUNA changelog

## 0.2.0 beta

- Speed: play the main loop at ½× or 2×, tape style (an octave down or up). The variations are made from the loop at that speed; each pool loop keeps its own speed, and it is saved with the session.
- Pool: loops no longer spill out of the pool column, and the ✕ that removes a loop is now at the left of its row.

## 0.1.0 beta

First beta, built on the BreakChopper web app's engine.

- Follow LUNA selection (on by default): click an audio clip in LUNA's timeline and it loads. You can also drag a file in from Finder, use Choose file, or press Use selected clip.
- BreakChopper detects each loop's own tempo (and so its length in beats) from its hits. Type your own tempo or beat count to override it; Detect goes back.
- Remove a variation with its ✕.
- Variations come out at the session's tempo, read where the clip sits (or at the playhead). Turn off Session tempo to type your own BPM.
- A pool of loops down the left: everything you load collects there. Click one to make it the main loop; give each its own length in beats.
- Mashup: chop the ticked loops in the pool together. Each is stretched to the main loop's tempo first, so their slices line up.
- Waveforms show both channels of a stereo loop, a grid of beats and bars, and the slice lines: where the chosen model cuts the main loop, and the slots each variation is built from.
- Play buttons on the main loop, on each loop in the pool and on each variation. Each loops until you press it again; one thing plays at a time.
- Grid: choose lines at bars, beats, 8ths or 16ths.
- A playhead line runs across whatever is playing.
- Edit any slice of a variation: click it to choose which slice plays there, pitch (semitones), reverse, repeats, level and mute. Edited slots are tinted; Reset slot goes back to what the model chose.
- Drag a slice onto another slot, in the same variation or another one from the same Generate, to copy it there; hold Alt to swap the two.
- Shift-click to select a range of slices: edits apply to all of them, and Loop this range makes them the whole variation (it loops them, and only they go to LUNA). Whole variation undoes it.
- Your work is kept in the LUNA session and reopens with it: the pool (loops from the session or Finder), the settings and every variation with its edits and loop range.
- All nine chop models: Grid, Transient and Glitch first, then Cage, Xenakis, Alphex, Autacker, Broad Camera and Sachet under Experimental. Character is greyed out for the models that don't use it (Grid, Transient, Glitch).
- Help: the full user guide in the window (Help, top right), adapted from the web app's.
- Controls: Slices, Variations, Seed, Character and Glitch.
- Send selected to LUNA: onto the selected track at LUNA's cursor (the selection start, or the playhead), end to end, in one undo step. With no audio track selected, onto a new track.
