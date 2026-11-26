// BreakChopper for LUNA: the Help window's topics. Classic script: sets globalThis.BreakChopperHelp.
(() => {
  const MODELS = [
    ['Grid', 'Fixed divisions, a protected first downbeat and direct grid-aligned reordering. Every slot can take any slice.'],
    ['Transient', 'Slices start at the loop\'s hits rather than at fixed divisions, and play mostly in source order with occasional nearby substitutions.'],
    ['Glitch', 'Grid-based reordering where some slots are reversed or shifted by a restrained musical interval. The Glitch amount sets how many.'],
    ['Cage (experimental)', 'Weighted chance operations introduce rests, recurrences and unexpected slice substitutions.'],
    ['Xenakis (experimental)', 'Probability clouds expand and contract across the phrase, creating controlled clusters and wider jumps, busiest in the middle.'],
    ['Alphex (experimental)', 'Grounded downbeats frame bursts of retriggers, reversals, neighbour pivots and restrained pitch edits.'],
    ['Autacker (experimental)', 'Deterministic rotations, interlocking offsets and mirrored cycles evolve as repeatable machine logic.'],
    ['Broad Camera (experimental)', 'Four-step motif recall, ghosted events and occasional reversals create imperfect, hazy repetition.'],
    ['Sachet (experimental)', 'Stable openings gather syncopation and compact retriggers toward progressive end-of-phrase fills.'],
  ];

  const TOPICS = {
    'Welcome': (v) => `
      <img class="help-logo" src="assets/BreakChopperWordmark.png" alt="BreakChopper">
      <h1>Welcome to BreakChopper</h1>
      <p class="help-version">For LUNA, version ${v}</p>
      <p>BreakChopper turns drum loops into playable rhythmic variations, right inside LUNA. Click a loop in your session, and BreakChopper reads its tempo, chops it and rearranges it into a bank of variations in time with your session. Edit any slice by hand, then send the ones you like back to the timeline.</p>
      <p>Load one loop for focused rearrangement, or pool several in Mashup mode, then move from reliable grid edits to transient-aware, stochastic and digitally fractured structures.</p>
      <p>EventField Audio is owned by British-Australian composer, producer and multi-instrumentalist James Richmond. The company was created to give a public home to bespoke musical applications first developed for James's own work. Those tools proved useful enough in real projects that they were refined and released for other musicians.</p>
      <p>All audio processing happens on your computer. Nothing is uploaded anywhere.</p>`,

    'Get started': () => `
      <h1>Get started</h1>
      <ol>
        <li><b>Click a drum loop in LUNA's timeline.</b> With <b>Follow LUNA selection</b> on, it loads straight into BreakChopper.</li>
        <li><b>Check the loop's tempo.</b> BreakChopper detects it; if it's wrong (half or double, say), type the right tempo or number of beats.</li>
        <li><b>Pick a chop model</b> and press <b>Generate</b>. Ten variations appear at the session's tempo.</li>
        <li><b>Listen</b> with each variation's ▶. Click a slice to edit it, or drag slices between variations.</li>
        <li><b>Send to LUNA:</b> click the track and place you want them in LUNA's timeline, tick the variations you want and press <b>Send selected to LUNA</b>.</li>
      </ol>
      <p>Your work is saved in the session and is there next time you open it.</p>`,

    'Main interface': () => `
      <h1>Main interface</h1>
      <h2>Pool</h2>
      <p>The left column holds every loop you've loaded. Click one to make it the main loop (outlined in blue); ▶ plays it; ✕ removes it. The tick decides whether it joins a Mashup. Each entry shows its tempo and length in beats.</p>
      <h2>Main loop</h2>
      <p>The loop being chopped, with both channels of a stereo file, the beat grid and amber lines where the chosen model will cut it.</p>
      <h2>Tempo</h2>
      <p><b>Session tempo / Output</b> is the tempo variations come out at. <b>Loop</b> is the main loop's own tempo and length in beats. <b>Grid</b> chooses the lines on the waveforms: bars, beats, 8ths or 16ths.</p>
      <h2>Chop</h2>
      <p><b>Model</b> is the rhythmic decision system. <b>Slices</b> is how many pieces the loop is cut into, which is also how many slots each variation has. <b>Variations</b> is how many to make (up to 24). <b>Seed</b>, <b>Character</b> and <b>Glitch</b> are explained in their own topics. <b>Mashup</b> chops the ticked pool loops together.</p>
      <h2>Variations</h2>
      <p>The generated bank. Blue lines mark each slot. Tick the ones to send to LUNA; ✕ removes one.</p>`,

    'Getting loops in': () => `
      <h1>Getting loops in</h1>
      <h2>Follow LUNA selection</h2>
      <p>On by default. Click an audio clip in LUNA's timeline and BreakChopper loads exactly the part of the file the clip plays, and reads the session's tempo where the clip sits. Clicking a clip that's already in the pool just selects it again.</p>
      <h2>Use selected clip</h2>
      <p>Does the same once, for when Follow LUNA selection is off.</p>
      <h2>From Finder</h2>
      <p>Drag one or several audio files (WAV, AIFF, MP3, M4A, FLAC) onto the window, or use <b>Choose file…</b>.</p>
      <p class="help-note">Dragging a clip off LUNA's timeline into BreakChopper doesn't work: LUNA moves the clip within the session instead of handing it over. Click it instead.</p>`,

    'Tempo': () => `
      <h1>Tempo</h1>
      <h2>The loop's tempo</h2>
      <p>When a loop arrives, BreakChopper listens for its hits and finds the tempo at which a whole number of beats fits the loop, preferring 4, 8 or 16 beats and tempos near 120 BPM. It shows as, for example, <b>Loop 92.4 BPM · 16 beats (detected)</b>.</p>
      <p>An evenly played beat sounds the same at half or double speed, so a half-time groove may be read at double tempo. Type the right tempo, or the right number of beats, to override it; <b>Detect</b> goes back. If the grid lines don't sit on the drums, this is the setting to fix.</p>
      <h2>The output tempo</h2>
      <p>With <b>Session tempo</b> on, variations come out at the session's tempo where the loop sits (or at the playhead). Turn it off to type your own Output BPM.</p>
      <h2>Speed</h2>
      <p>Under the main loop, <b>½×</b> and <b>2×</b> play it at half or double speed, tape style: half speed is twice as long and an octave down, double speed half as long and an octave up. The loop's tempo changes with it (a 100 BPM loop at ½× is 50 BPM), and the variations are made from the loop at that speed. With Session tempo on, they're then fitted to the session's tempo, keeping the new pitch; turn Session tempo off to keep the slower or faster groove.</p>
      <h2>Retiming</h2>
      <p>When the loop's tempo and the output tempo differ, variations are retimed with short overlapping audio windows, which keeps the pitch while changing the length. Moderate changes sound cleanest; extreme ones add texture. When they match, the audio isn't processed at all.</p>`,

    'Chop models': () => `
      <h1>Chop models</h1>
      <p>Every model writes into the same fixed number of output slots. The models change which slice plays in a slot, and how, but never move the slot itself, so the downbeat, bar length and pulse stay intact. The first slot always plays the loop's first slice.</p>
      ${MODELS.map(([name, text]) => `<h2>${name}</h2><p>${text}</p>`).join('')}
      <h2>Character</h2>
      <p>For the experimental models, Character sets how far variations stray from the original loop. At 0% they stay close to the source order; raising it increases each model's own probability, recurrence, density, transformation or phrase-building rules. Grid, Transient and Glitch don't use it, so it's greyed out for them. The default, 55%, aims for a clearly recognisable result that stays practical.</p>
      <h2>Glitch</h2>
      <p>For the Glitch model, the probability that a slot is processed. Affected slots are reversed or shifted by a restrained musical interval, but their length never changes, so later events stay locked to the grid.</p>
      <p class="help-note">These models are original rhythmic interpretations informed by the wider language of experimental and electronic music. They acknowledge creative lineages without reproducing any artist's compositions, recordings or proprietary process.</p>`,

    'Seed': () => `
      <h1>Seed and repeatability</h1>
      <p>Seed is an optional randomisation key. The same loop, model, settings and seed give the same family of variations, here and in the BreakChopper web app. Leave it blank for a new seed every time; the status line shows the seed each Generate used.</p>
      <p>Any whole number from 0 to 4,294,967,295 works. Short memorable values such as 7, 42, 101, 808, 2026 or 31415 are good starting points. Text works too: BreakChopper turns it into a number.</p>`,

    'Mashup mode': () => `
      <h1>Mashup mode</h1>
      <p>With two or more loops in the pool, turn on <b>Mashup</b> to chop every ticked loop together. Slices come from all of them; variations keep the main loop's length and name.</p>
      <p>Before chopping, each loop is stretched to the main loop's tempo (from its own detected or set tempo), so their slices line up. Loops with related tempos and feels give the most coherent results; contrasting ones make more abrupt, collage-like breaks.</p>`,

    'Editing slices': () => `
      <h1>Editing slices</h1>
      <h2>One slice</h2>
      <p>Click a slice in a variation. It's outlined and the editor opens below the list:</p>
      <ul>
        <li><b>Plays slice</b>: which slice of the loop plays in this slot.</li>
        <li><b>Pitch</b>: semitones up or down (to 24).</li>
        <li><b>Reverse</b>: play it backwards.</li>
        <li><b>Repeats</b>: retrigger it 2, 3, 4, 6 or 8 times within the slot.</li>
        <li><b>Level</b> and <b>Mute</b>.</li>
      </ul>
      <p>Changes are heard at once, even while it plays. ◀ ▶ move to the neighbouring slot; <b>Reset</b> goes back to what the model chose; <b>Done</b> closes the editor. Edited slots stay tinted.</p>
      <h2>A range</h2>
      <p>Click a slice, then Shift-click another to select everything between. Edits then apply to all of them. <b>Loop this range</b> makes that section the whole variation: it loops on its own and is all that goes to LUNA. <b>Whole variation</b> undoes it.</p>
      <h2>Dragging</h2>
      <p>Drag a slice onto another slot, in the same variation or another one, to copy it there. Hold Alt as you let go to swap the two. Esc cancels. Slices move only between variations made by the same Generate.</p>
      <p>Every slice is faded in and out over 3 ms where it's cut, so joins don't click.</p>`,

    'Playback': () => `
      <h1>Playback</h1>
      <p>▶ plays the main loop, any pool loop or any variation on a loop; ■ stops it. Only one thing plays at a time, and a white line shows where it is. A variation with a loop range plays just that range.</p>
      <p>Space stops playback. Closing the window stops it too. Playback is a preview inside BreakChopper; it doesn't use LUNA's transport.</p>`,

    'Sending to LUNA': () => `
      <h1>Sending to LUNA</h1>
      <p>In LUNA's timeline, click the track and the place where the chops should start. Then tick the variations you want and press <b>Send selected to LUNA</b>.</p>
      <ul>
        <li>They go onto the selected audio track at the cursor (the start of the selection, or the playhead), one after another.</li>
        <li>With no audio track selected, they go onto a new track named after the loop.</li>
        <li>Each variation is one clip, with your slice edits and loop range already in it, and the whole send is one undo step.</li>
      </ul>
      <p>The audio is copied into the session's own audio folder, so the session stays complete if you move it.</p>`,

    'Saving': () => `
      <h1>Saving</h1>
      <p>BreakChopper saves your work inside the LUNA session a moment after every change, and it's back when you reopen the session: the pool, the main loop, your settings and every variation with its edits and loop range. Each session keeps its own.</p>
      <p>Variations are saved as the choices they're made of rather than as audio, so the session file stays small; they're rebuilt exactly when the session opens.</p>
      <p class="help-note">Loops loaded with Choose file… can't be reloaded, because LUNA doesn't tell BreakChopper where those files live, so they aren't kept. Use clips from the session, or drag files in from Finder, for loops you want to keep.</p>`,

    'License & terms': () => `
      <h1>License and terms</h1>
      <p>BreakChopper for LUNA is copyright 2026 James Richmond (EventField Audio). All rights reserved. You may use it free of charge to make music, including music you release or sell; the audio you make with it is yours. You may not copy, modify, redistribute or sell the software or its source code without written permission.</p>
      <p>It includes the LUNA Builder SDK from Universal Audio (Apache License 2.0) and the Space Grotesk and IBM Plex Mono fonts (SIL Open Font License).</p>
      <p>BreakChopper is provided on an "as is" and "as available" basis. To the fullest extent permitted by applicable law, EventField Audio and James Richmond disclaim all express, implied and statutory warranties, including merchantability, fitness for a particular purpose, accuracy, availability, title and non-infringement.</p>
      <p>Use is entirely at your own risk. You are responsible for backing up source material, checking the audio you send to your sessions and making sure you hold the rights and permissions required for every recording you load, process, publish or distribute.</p>
      <p>To the fullest extent permitted by law, EventField Audio and James Richmond will not be liable for direct, indirect, incidental, special, consequential, exemplary or punitive loss, including loss of data, revenue, profit, opportunity or goodwill, arising from use of or inability to use the software.</p>
      <p>The software does not grant rights to third-party recordings or other protected material. These terms do not exclude rights or liabilities that cannot legally be excluded. They are general product terms and not a substitute for legal advice in your jurisdiction.</p>`,
  };
  globalThis.BreakChopperHelp = { TOPICS };
})();
