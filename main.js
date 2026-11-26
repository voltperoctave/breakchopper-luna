// BreakChopper for LUNA: the window. Engine: engine.js (shared with the web app). LUNA: logic.js.
(() => {
  const E = globalThis.BreakChopperEngine;
  const L = globalThis.BreakChopperLuna;
  const V = globalThis.BREAKCHOPPER ?? { version: '?', stage: '' };
  const $ = (id) => document.getElementById(id);
  $('ver').textContent = `${V.version}${V.stage ? ` ${V.stage}` : ''}`;

  // ---------- Help ----------
  const HELP = globalThis.BreakChopperHelp?.TOPICS ?? {};
  function showHelp(topic) {
    $('help-text').innerHTML = HELP[topic](`${V.version}${V.stage ? ` ${V.stage}` : ''}`);
    for (const button of $('help-nav').children) button.classList.toggle('on', button.textContent === topic);
    $('help-text').scrollTop = 0;
  }
  for (const topic of Object.keys(HELP)) {
    const button = document.createElement('button');
    button.textContent = topic;
    button.onclick = () => showHelp(topic);
    $('help-nav').append(button);
  }
  $('help-open').onclick = () => { showHelp('Welcome'); $('help').showModal(); };
  $('help-close').onclick = () => $('help').close();

  const MODELS = {
    Grid: 'Fixed divisions, a protected first downbeat and direct grid-aligned reordering.',
    Transient: 'Attack-aware slices played mostly in source order with occasional nearby substitutions.',
    Cage: 'Weighted chance operations introduce rests, recurrences and unexpected slice substitutions.',
    Xenakis: 'Probability clouds expand and contract across the phrase, creating controlled clusters and wider jumps.',
    Alphex: 'Grounded downbeats frame bursts of retriggers, reversals, neighbour pivots and restrained pitch edits.',
    Autacker: 'Deterministic rotations, interlocking offsets and mirrored cycles evolve as repeatable machine logic.',
    'Broad Camera': 'Four-step motif recall, ghosted events and occasional reversals create imperfect, hazy repetition.',
    Sachet: 'Stable openings gather syncopation and compact retriggers toward progressive end-of-phrase fills.',
    Glitch: 'Grid-based reordering with occasional fixed-length reverse or pitch-shifted slices.',
  };
  // The everyday models first; the rest under Experimental.
  const MAIN_MODELS = ['Grid', 'Transient', 'Glitch'];
  for (const name of MAIN_MODELS) $('model').add(new Option(name, name));
  const experimental = document.createElement('optgroup');
  experimental.label = 'Experimental';
  for (const name of Object.keys(MODELS).filter((n) => !MAIN_MODELS.includes(n))) experimental.append(new Option(name, name));
  $('model').append(experimental);
  /** Models that don't use the Character control. */
  const NO_CHARACTER = new Set(['Grid', 'Transient', 'Glitch']);

  let luna;
  let session;
  let pool = [];       // loaded loops: { id, name, data, beats, included, startTick?, clipId?, key }
  let source;          // the main loop: one of pool
  let variations = []; // { name, data, seed, selected }
  let busy = false;
  let audio;
  let playing;         // { node, id }

  const status = (text, error = false) => { $('status').textContent = text; $('status').classList.toggle('error', error); };
  const fail = (error) => status(error?.message ?? String(error), true);

  // ---------- tempo: the session's, unless you turn it off and type your own ----------

  function tempoTick() {
    return source?.startTick ?? session?.transport?.tick ?? 0;
  }
  function targetBpm() {
    if ($('follow').checked) return L.sessionTempo(session, tempoTick());
    const bpm = Number($('bpm').value);
    return bpm >= 20 && bpm <= 400 ? bpm : undefined;
  }
  /**
   * A pool loop's sound at its Speed: tape style, so half speed is twice as long and an octave
   * down, double speed half as long and an octave up. Everything plays, draws and chops this.
   */
  function sound(item) {
    const speed = item?.speed ?? 1;
    if (!item || speed === 1) return item?.data;
    item.varispeed ??= {};
    item.varispeed[speed] ??= varispeed(item.data, speed);
    return item.varispeed[speed];
  }
  function varispeed(data, speed) {
    const length = Math.max(1, Math.round(data.length / speed));
    const channels = data.channels.map((input) => {
      const out = new Float32Array(length);
      for (let i = 0; i < length; i++) {
        const at = i * speed, j = Math.floor(at), f = at - j;
        out[i] = (input[j] ?? 0) * (1 - f) + (input[j + 1] ?? input[j] ?? 0) * f;
      }
      return out;
    });
    return { sampleRate: data.sampleRate, length, channels };
  }
  const SPEED_NAME = { 0.5: 'half speed', 1: '', 2: 'double speed' };
  const loopBpm = (item) => { if (!item || !(item.beats > 0)) return undefined; const d = sound(item); return (60 * item.beats) / (d.length / d.sampleRate); };
  function sourceBpm() {
    return loopBpm(source);
  }
  function showTempo() {
    const follow = $('follow').checked;
    $('bpm').disabled = follow;
    if (follow) {
      const bpm = L.sessionTempo(session, tempoTick());
      if (bpm) $('bpm').value = String(Math.round(bpm * 100) / 100);
    }
    const target = targetBpm();
    const from = sourceBpm();
    const speed = SPEED_NAME[source?.speed ?? 1];
    $('tempo-note').textContent = !source || !from ? ''
      : `Loop plays at ${from.toFixed(1)} BPM${speed ? ` (${speed})` : ''}; variations come out at ${target ? `${Math.round(target * 100) / 100} BPM` : 'its own tempo'}.`;
    updateButtons();
  }
  $('follow').onchange = showTempo;
  $('bpm').oninput = showTempo;
  // The loop's own tempo and length in beats are the same setting: change either.
  const round2 = (n) => Math.round(n * 100) / 100;
  function showLoopTempo() {
    const bpm = loopBpm(source);
    $('loop-bpm').value = bpm ? String(round2(bpm)) : '';
    $('beats').value = source ? String(round2(source.beats)) : '';
    const manual = source && (!source.detected || Math.abs(source.beats - source.detected.beats) > 0.001);
    $('loop-source').textContent = !source ? '' : !source.detected ? '(couldn\'t detect: set it)' : manual ? `(yours; detected ${round2(source.detected.bpm)})` : '(detected)';
    $('detect').disabled = !source?.detected || !manual;
  }
  function setBeats(beats) {
    if (!source || !(beats > 0)) return;
    source.beats = beats;
    renderPool(); drawMain(); showTempo(); saveSoon();
  }
  $('beats').onchange = () => { setBeats(Number($('beats').value)); showLoopTempo(); };
  $('loop-bpm').onchange = () => {
    const bpm = Number($('loop-bpm').value);
    if (source && bpm >= 20 && bpm <= 400) setBeats((bpm * (sound(source).length / sound(source).sampleRate)) / 60);
    showLoopTempo();
  };
  $('detect').onclick = () => { if (source?.detected) { setBeats(source.detected.beats); showLoopTempo(); } };

  // ---------- loading a loop ----------

  function context() {
    audio ??= new AudioContext();
    return audio;
  }
  async function decode(bytes) {
    const buffer = await context().decodeAudioData(bytes);
    return E.audioBufferToData(buffer);
  }
  // ---------- the pool ----------

  /** Add a loop to the pool (or find it there) and make it the main loop. */
  function addToPool(next) {
    const found = pool.find((item) => item.key === next.key);
    if (found) return selectLoop(found.id, `${found.name} is already in the pool.`);
    const seconds = next.data.length / next.data.sampleRate;
    const detected = L.detectTempo(next.data);
    const bpm = L.sessionTempo(session, next.startTick ?? session?.transport?.tick ?? 0) ?? (Number($('bpm').value) || 120);
    const item = { ...next, id: `${Date.now()}-${pool.length}`, detected, beats: detected?.beats ?? L.guessBeats(seconds, bpm), included: true };
    pool.push(item);
    selectLoop(item.id, `Added ${item.name}. Check its loop length, then Generate.`);
    saveSoon();
  }
  function selectLoop(id, message) {
    const item = pool.find((p) => p.id === id);
    if (!item) return;
    stop();
    source = item;
    showLoopTempo();
    const seconds = sound(item).length / sound(item).sampleRate;
    $('source-name').textContent = item.name;
    for (const b of document.querySelectorAll('#speed button')) b.classList.toggle('on', Number(b.dataset.speed) === (item.speed ?? 1));
    $('source-info').textContent = `${seconds.toFixed(2)} s · ${source.data.channels.length === 1 ? 'mono' : 'stereo'} · ${source.data.sampleRate / 1000} kHz${source.startTick !== undefined ? ' · from the session' : ''}`;
    drawMain();
    showPlaying();
    showTempo();
    if (message) status(message);
  }
  function removeLoop(id) {
    if (playing?.id === `pool:${id}`) stop();
    pool = pool.filter((p) => p.id !== id);
    if (source?.id === id) {
      source = undefined;
      if (pool.length) return selectLoop(pool[pool.length - 1].id);
      $('source-name').textContent = 'Click a clip in LUNA, or drag a loop here from Finder';
      $('source-info').textContent = '';
      drawMain();
    }
    showPlaying();
    showTempo();
    showLoopTempo();
    saveSoon();
  }
  function renderPool() {
    const list = $('pool-list');
    if (!pool.length) {
      const note = document.createElement('div');
      note.className = 'muted';
      note.style.fontSize = '12px';
      note.textContent = 'Loops you load collect here. Click one to chop it; tick several and turn on Mashup to chop them together. Drop files here too.';
      return list.replaceChildren(note);
    }
    list.replaceChildren(...pool.map((item) => {
      const row = document.createElement('div');
      row.className = `loop${item === source ? ' main' : ''}`;
      row.title = 'Click to make this the main loop';
      row.onclick = () => selectLoop(item.id);
      const top = document.createElement('div');
      top.className = 'top';
      const tick = document.createElement('input');
      tick.type = 'checkbox';
      tick.checked = item.included;
      tick.title = 'Use in Mashup';
      tick.onclick = (event) => event.stopPropagation();
      tick.onchange = () => { item.included = tick.checked; updateButtons(); saveSoon(); };
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = item.name;
      const x = document.createElement('button');
      x.className = 'x';
      x.textContent = '✕';
      x.title = 'Remove from the pool';
      x.onclick = (event) => { event.stopPropagation(); removeLoop(item.id); };
      const play = document.createElement('button');
      const on = playing?.id === `pool:${item.id}`;
      play.className = `play${on ? ' on' : ''}`;
      play.textContent = on ? '■' : '▶';
      play.title = on ? 'Stop' : 'Play this loop';
      play.onclick = (event) => { event.stopPropagation(); toggle(`pool:${item.id}`, sound(item)); };
      top.append(x, tick, play, name);
      const meta = document.createElement('div');
      meta.className = 'meta';
      const bpm = loopBpm(item);
      meta.textContent = `${bpm ? `${bpm.toFixed(1)} BPM · ` : ''}${round2(item.beats)} beats${(item.speed ?? 1) !== 1 ? ` · ${item.speed === 0.5 ? '½×' : '2×'}` : ''}`;
      const wave = document.createElement('canvas');
      wave.className = 'wave';
      wave.dataset.play = `pool:${item.id}`;
      row.append(top, meta, wave);
      requestAnimationFrame(() => drawWave(wave, sound(item), item === source ? 'var(--blue)' : 'var(--faint)'));
      return row;
    }));
  }
  /** Read and decode a file on disk (cut to a clip's part of it when given). */
  async function readPath(path, extra = {}) {
    if (!luna) throw new Error('Not connected to LUNA yet.');
    const name = extra.name ?? path.split('/').pop();
    status(`Reading ${name}…`);
    const response = await fetch(await L.mediaUrl(luna, path));
    if (!response.ok) throw new Error(`LUNA could not serve ${name} (${response.status}).`);
    let data = await decode(await response.arrayBuffer());
    if (extra.startNs !== undefined) data = L.cropToClip(data, extra.startNs, extra.stopNs);
    return {
      name, data, path, startNs: extra.startNs, stopNs: extra.stopNs, startTick: extra.startTick, clipId: extra.clipId,
      key: extra.clipId ? `clip:${extra.clipId}` : `path:${path}`,
    };
  }
  async function loadPath(path, extra = {}) {
    addToPool(await readPath(path, extra));
  }
  async function loadFile(file) {
    status(`Reading ${file.name}…`);
    addToPool({ name: file.name, data: await decode(await file.arrayBuffer()), key: `file:${file.name}:${file.size}:${file.lastModified}` });
  }
  const guard = (fn) => async (...args) => {
    if (busy) return;
    busy = true; updateButtons();
    try { await fn(...args); } catch (error) { fail(error); } finally { busy = false; updateButtons(); }
  };

  $('use-selected').onclick = guard(async () => {
    if (!session) throw new Error('Open a session in LUNA first.');
    const clip = await L.selectedClip(session);
    if (!clip) throw new Error('Select an audio clip in LUNA\'s timeline first (click it), then press Use selected clip.');
    const found = await L.clipSource(session, clip);
    await loadPath(found.path, { name: found.name, startNs: found.startNs, stopNs: found.stopNs, startTick: found.startTick, clipId: clip.id });
  });

  // Follow LUNA selection: clicking an audio clip in LUNA's timeline loads it. (Dragging a clip
  // off the timeline moves it inside LUNA and gives the Add On nothing to read.)
  let followTimer;
  let quietUntil = 0; // LUNA selects what a send makes: don't load our own chops back in
  function selectionChanged() {
    clearTimeout(followTimer);
    followTimer = setTimeout(async () => {
      if (!$('follow-selection').checked || busy || !session || !luna || Date.now() < quietUntil) return;
      try {
        const clip = await L.selectedClip(session);
        if (!clip || clip.id === source?.clipId) return;
        const known = pool.find((item) => item.key === `clip:${clip.id}`);
        if (known) return selectLoop(known.id);
        busy = true; updateButtons();
        const found = await L.clipSource(session, clip);
        await loadPath(found.path, { name: found.name, startNs: found.startNs, stopNs: found.stopNs, startTick: found.startTick, clipId: clip.id });
      } catch (error) { fail(error); } finally { busy = false; updateButtons(); }
    }, 250);
  }
  $('follow-selection').onchange = selectionChanged;
  $('choose').onclick = () => $('file').click();
  $('file').onchange = guard(async () => { const files = [...$('file').files]; $('file').value = ''; for (const file of files) await loadFile(file); });

  // Drops: LUNA hands file drags to the page as paths (Finder, and LUNA's browser if it sends
  // files); a browser drop carries File objects. Anything else is reported, so we can see what
  // a drag from LUNA's timeline brings.
  const drop = $('drop');
  if (Luna.canDropPaths()) {
    Luna.onPathDrop({
      dragOver: () => { drop.classList.add('hot'); $('pool').classList.add('hot'); },
      dragLeave: () => { drop.classList.remove('hot'); $('pool').classList.remove('hot'); },
      drop: guard(async ({ paths }) => {
        drop.classList.remove('hot'); $('pool').classList.remove('hot');
        const audioPaths = paths.filter((p) => L.AUDIO.test(p));
        if (!audioPaths.length) throw new Error(paths.length ? `That isn't an audio file BreakChopper can read: ${paths[0].split('/').pop()}` : 'Nothing came with that drag.');
        for (const path of audioPaths) await loadPath(path);
      }),
    });
  }
  document.addEventListener('dragover', (event) => { if (event.dataTransfer?.types.includes(SLOT_DRAG)) return; event.preventDefault(); drop.classList.add('hot'); $('pool').classList.add('hot'); });
  document.addEventListener('dragleave', (event) => { if (!event.relatedTarget) { drop.classList.remove('hot'); $('pool').classList.remove('hot'); } });
  document.addEventListener('drop', guard(async (event) => {
    if (event.dataTransfer?.types.includes(SLOT_DRAG)) return;
    event.preventDefault();
    drop.classList.remove('hot'); $('pool').classList.remove('hot');
    const files = [...(event.dataTransfer?.files ?? [])].filter((f) => L.AUDIO.test(f.name) || f.type.startsWith('audio/'));
    if (files.length) { for (const file of files) await loadFile(file); return; }
    const text = event.dataTransfer?.getData('text/plain')?.trim();
    const path = text?.split('\n').map((line) => line.trim().replace(/^file:\/\//, '')).map(decodeURI).find((p) => L.AUDIO.test(p));
    if (path) return loadPath(path);
    const types = [...(event.dataTransfer?.types ?? [])];
    throw new Error(`BreakChopper couldn't read that drop${types.length ? ` (it brought: ${types.join(', ')})` : ''}. Click the clip in LUNA\'s timeline instead.`);
  }));

  // ---------- generating ----------

  $('model').onchange = () => {
    $('model-note').textContent = MODELS[$('model').value];
    $('glitch-field').hidden = $('model').value !== 'Glitch';
    const unused = NO_CHARACTER.has($('model').value);
    $('character').disabled = unused;
    $('character-field').style.opacity = unused ? '.4' : '';
    $('character-field').title = unused ? `${$('model').value} doesn't use Character` : 'How far variations stray from the original loop';
    drawMain();
  };
  $('slices').onchange = drawMain;
  $('grid').onchange = () => { drawMain(); renderPool(); renderVariations(); };
  $('model').onchange();

  $('generate').onclick = guard(async () => {
    if (!source) return;
    stop();
    status('Chopping, rearranging and rendering variations…');
    await new Promise((resolve) => setTimeout(resolve, 20));
    const model = $('model').value;
    const baseSeed = E.seedFromText($('seed').value);
    const count = Math.max(1, Math.min(24, Number($('count').value) || 10));
    const target = targetBpm();
    const from = sourceBpm();
    const stem = source.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '') || 'loop';
    const token = model.toLowerCase().replace(/[^a-z0-9]+/g, '');
    // Mashup: the ticked loops, each stretched to the main loop's tempo so their slices line up.
    const mashup = $('mashup').checked;
    const ticked = pool.filter((item) => item.included);
    const members = mashup && ticked.length ? (ticked.includes(source) ? ticked : [source, ...ticked]) : [source];
    const mainBpm = loopBpm(source);
    const recipe = {
      mainKey: source.key, mainBeats: source.beats, mainSpeed: source.speed ?? 1,
      members: members.map((item) => ({ key: item.key, beats: item.beats, speed: item.speed ?? 1 })),
    };
    const inputs = inputsFor(recipe);
    variations = [];
    editing = undefined;
    $('slot-editor').hidden = true;
    for (let i = 0; i < count; i++) {
      const seed = (baseSeed + Math.imul(i + 1, 0x9e3779b1)) >>> 0;
      const options = {
        slices: Number($('slices').value), model, seed,
        character: Number($('character').value), glitchAmount: Number($('glitch').value),
        targetLength: sound(source).length,
      };
      const plan = E.planVariation(inputs, options);
      const item = {
        id: `${seed}-${i}`, name: `${stem}_bchop_${token}${String(i + 1).padStart(2, '0')}.wav`, seed, selected: true,
        beats: source.beats, inputs, recipe, options, plan, original: structuredClone(plan), from, target,
        sliceTotal: E.sliceCount(inputs, options),
      };
      render(item);
      variations.push(item);
    }
    renderVariations();
    saveSoon();
    const speedName = SPEED_NAME[source.speed ?? 1];
    status(`Generated ${variations.length} ${model} variation${variations.length === 1 ? '' : 's'}${members.length > 1 ? ` from ${members.length} loops` : ''}${speedName ? ` from the loop at ${speedName}` : ''}${target && from && Math.abs(target - from) >= 0.01 ? ` at ${Math.round(target * 100) / 100} BPM` : ''}. Seed ${baseSeed}.`);
  });

  /**
   * The audio a Generate chopped: the main loop and, for a mashup, the other loops, each
   * stretched to the main loop's tempo. Made from a recipe (pool keys and loop lengths) so a
   * reopened session makes exactly the same; shared by every variation of that Generate.
   */
  const inputCache = new Map();
  function inputsFor(recipe) {
    const id = JSON.stringify(recipe);
    if (inputCache.has(id)) return inputCache.get(id);
    const find = (key) => pool.find((item) => item.key === key);
    const main = find(recipe.mainKey);
    if (!main) throw new Error('A loop these variations were made from is no longer in the pool.');
    const bpmOf = (data, beats) => (beats > 0 ? (60 * beats) / (data.length / data.sampleRate) : undefined);
    const at = (item, speed) => sound({ ...item, speed: speed ?? 1, varispeed: item.varispeed ??= {} });
    const mainBpm = bpmOf(at(main, recipe.mainSpeed), recipe.mainBeats);
    const inputs = recipe.members.map(({ key, beats, speed }) => {
      const item = find(key);
      if (!item) throw new Error('A loop these variations were made from is no longer in the pool.');
      const data = at(item, speed);
      const bpm = bpmOf(data, beats);
      if (key === recipe.mainKey || !bpm || !mainBpm || Math.abs(bpm - mainBpm) < 0.01) return data;
      return E.timeStretchAudio(data, Math.round(data.length * bpm / mainBpm));
    });
    inputCache.set(id, inputs);
    return inputs;
  }

  function removeVariation(item) {
    if (playing?.id === item.id) stop();
    if (editing?.item === item) { editing = undefined; $('slot-editor').hidden = true; }
    variations = variations.filter((v) => v !== item);
    renderVariations();
    saveSoon();
    status(`Removed ${item.name.replace(/\.wav$/, '')}.`);
  }

  /** Render a variation from its plan, at the target tempo. */
  function render(item) {
    const chopped = E.renderPlan(item.inputs, item.options, item.plan);
    item.data = E.retimeAudio(chopped, !!item.target, item.from ?? null, item.target ?? 0);
  }
  /** Where each slot starts, in frames, last edge included. */
  const slotEdges = (item) => Array.from({ length: item.plan.length + 1 }, (_, k) => Math.floor((k * item.data.length) / item.plan.length));

  function renderVariations() {
    const list = $('variations');
    list.replaceChildren();
    $('var-count').textContent = variations.length ? `(${variations.filter((v) => v.selected).length} of ${variations.length} selected)` : '';
    if (!variations.length) {
      const note = document.createElement('div');
      note.className = 'muted';
      note.textContent = 'Generated variations appear here.';
      list.append(note);
    }
    for (const item of variations) {
      const row = document.createElement('div');
      row.className = 'var';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = item.selected;
      check.title = 'Send this one to LUNA';
      check.onchange = () => { item.selected = check.checked; renderVariations(); saveSoon(); };
      const play = document.createElement('button');
      play.className = `play${playing?.id === item.id ? ' on' : ''}`;
      play.textContent = playing?.id === item.id ? '■' : '▶';
      play.title = item.name;
      play.onclick = () => toggle(item.id, item);
      const wave = document.createElement('canvas');
      wave.className = 'wave';
      wave.dataset.play = item.id;
      wave.title = `${item.name} (seed ${item.seed}): click a slice to edit it, Shift-click to select a range, drag it onto another slot to copy it there (Alt to swap)`;
      const slotAt = (event) => {
        const rect = wave.getBoundingClientRect();
        return Math.max(0, Math.min(item.plan.length - 1, Math.floor(((event.clientX - rect.left) / rect.width) * item.plan.length)));
      };
      wave.dataset.variation = item.id;
      wave.onclick = (event) => {
        if (dragged) { dragged = false; return; } // the end of a drag, not a click
        editSlot(item, slotAt(event), event.shiftKey);
      };
      // Drag a slice with the mouse (LUNA's window keeps HTML drag and drop for files).
      wave.onpointerdown = (event) => {
        if (event.button !== 0 || event.shiftKey) return;
        dragging = { item, slot: slotAt(event), x: event.clientX, y: event.clientY, active: false };
      };
      const x = document.createElement('button');
      x.className = 'x';
      x.textContent = '✕';
      x.title = 'Remove this variation';
      x.onclick = () => removeVariation(item);
      row.append(check, play, wave, x);
      list.append(row);
      const edited = item.plan.map((slot, k) => JSON.stringify(slot) !== JSON.stringify(item.original[k]));
      drawWave(wave, item.data, 'var(--amber)', {
        beats: item.beats, slices: slotEdges(item), sliceColor: 'rgba(114,203,211,.75)',
        highlight: editing?.item === item ? range() : undefined, edited, slots: item.plan.length,
        region: item.region,
      });
    }
    updateButtons();
  }
  // ---------- editing one slot of a variation ----------

  let editing; // { item, slot, end }: the slot clicked, and the other end of a Shift-click range
  const SLOT_DRAG = 'application/x-breakchopper-slot';
  /** The selected slots, first and last. */
  const range = () => (editing ? [Math.min(editing.slot, editing.end), Math.max(editing.slot, editing.end)] : undefined);
  const eachSelected = (fn) => { const [a, b] = range(); for (let k = a; k <= b; k++) fn(editing.item.plan[k], k); };
  const semitones = (ratio) => Math.round(12 * Math.log2(ratio || 1));
  function editSlot(item, slot, extend = false) {
    editing = extend && editing?.item === item ? { item, slot: editing.slot, end: slot } : { item, slot, end: slot };
    const [a, b] = range();
    const { sliceIndex, treatment } = item.plan[editing.slot];
    const short = item.name.replace(/\.wav$/, '').split('_').pop();
    $('slot-title').textContent = a === b ? `${short} · slot ${a + 1} of ${item.plan.length}` : `${short} · slots ${a + 1}–${b + 1} of ${item.plan.length}`;
    $('slot-loop').disabled = false;
    $('slot-whole').disabled = !item.region;
    const select = $('slot-slice');
    if (select.options.length !== item.sliceTotal) {
      select.replaceChildren(...Array.from({ length: item.sliceTotal }, (_, k) => new Option(String(k + 1), String(k))));
    }
    select.value = String(sliceIndex);
    $('slot-pitch').value = String(semitones(treatment.pitchRatio));
    $('slot-reverse').checked = treatment.reverse;
    $('slot-retrig').value = String(treatment.retriggers);
    $('slot-gain').value = String(treatment.gain);
    $('slot-mute').checked = treatment.mute;
    $('slot-editor').hidden = false;
    renderVariations();
  }
  /** Re-render the variation being edited, keeping it playing. */
  function rerender(item) {
    render(item);
    if (playing?.id === item.id) restart(item.id, item);
    renderVariations();
    saveSoon();
  }
  /** Each control changes just its own setting, on every selected slot. */
  const onEdit = (id, event, change) => { $(id)[event] = () => { if (!editing) return; eachSelected(change); rerender(editing.item); }; };
  onEdit('slot-slice', 'onchange', (slot) => { slot.sliceIndex = Number($('slot-slice').value); });
  onEdit('slot-pitch', 'onchange', (slot) => { slot.treatment.pitchRatio = 2 ** (Math.max(-24, Math.min(24, Math.round(Number($('slot-pitch').value) || 0))) / 12); });
  onEdit('slot-reverse', 'onchange', (slot) => { slot.treatment.reverse = $('slot-reverse').checked; });
  onEdit('slot-retrig', 'onchange', (slot) => { slot.treatment.retriggers = Number($('slot-retrig').value); });
  onEdit('slot-gain', 'onchange', (slot) => { slot.treatment.gain = Number($('slot-gain').value); });
  onEdit('slot-mute', 'onchange', (slot) => { slot.treatment.mute = $('slot-mute').checked; });
  $('slot-prev').onclick = () => editing && editSlot(editing.item, (editing.slot + editing.item.plan.length - 1) % editing.item.plan.length);
  $('slot-next').onclick = () => editing && editSlot(editing.item, (editing.slot + 1) % editing.item.plan.length);
  $('slot-reset').onclick = () => {
    if (!editing) return;
    eachSelected((slot, k) => { editing.item.plan[k] = structuredClone(editing.item.original[k]); });
    editSlot(editing.item, editing.slot);
    rerender(editing.item);
  };
  // Loop range: the selected slots become the variation (preview loops them; that is what is sent).
  $('slot-loop').onclick = () => {
    if (!editing) return;
    const [from, to] = range();
    editing.item.region = { from, to };
    $('slot-whole').disabled = false;
    rerender(editing.item);
    status(`${editing.item.name.replace(/\.wav$/, '')} is now slots ${from + 1}–${to + 1}: that loops, and that is what goes to LUNA.`);
  };
  $('slot-whole').onclick = () => {
    if (!editing) return;
    editing.item.region = undefined;
    $('slot-whole').disabled = true;
    rerender(editing.item);
  };

  let dragging; // { item, slot, x, y, active } while the mouse is down on a variation
  let dragged = false;
  /** The variation slot under a point on screen, if any. */
  function slotUnder(x, y) {
    const canvas = document.elementFromPoint(x, y)?.closest?.('canvas[data-variation]');
    const item = canvas && variations.find((v) => v.id === canvas.dataset.variation);
    if (!item) return undefined;
    const rect = canvas.getBoundingClientRect();
    return { item, slot: Math.max(0, Math.min(item.plan.length - 1, Math.floor(((x - rect.left) / rect.width) * item.plan.length))) };
  }
  const ghost = document.createElement('div');
  ghost.style.cssText = 'position:fixed;pointer-events:none;z-index:9;padding:2px 7px;border-radius:5px;background:var(--amber);color:#0d0c11;font:600 11px var(--mono);display:none';
  document.body.append(ghost);
  addEventListener('pointermove', (event) => {
    if (!dragging) return;
    if (!dragging.active && Math.hypot(event.clientX - dragging.x, event.clientY - dragging.y) < 6) return;
    dragging.active = true;
    const short = (item) => item.name.replace(/\.wav$/, '').split('_').pop();
    const over = slotUnder(event.clientX, event.clientY);
    ghost.textContent = `${short(dragging.item)} slot ${dragging.slot + 1}${over ? ` → ${event.altKey ? 'swap with' : ''} ${short(over.item)} slot ${over.slot + 1}` : ''}`;
    ghost.style.left = `${event.clientX + 12}px`;
    ghost.style.top = `${event.clientY + 12}px`;
    ghost.style.display = 'block';
    document.body.style.cursor = over ? 'copy' : 'no-drop';
  });
  addEventListener('pointerup', (event) => {
    const was = dragging;
    dragging = undefined;
    ghost.style.display = 'none';
    document.body.style.cursor = '';
    if (!was?.active) return;
    dragged = true; // swallow the click that follows
    setTimeout(() => { dragged = false; }, 0);
    const over = slotUnder(event.clientX, event.clientY);
    if (over) dropSlot({ id: was.item.id, slot: was.slot }, over.item, over.slot, event.altKey);
  });
  addEventListener('keydown', (event) => { if (event.key === 'Escape' && dragging) { dragging = undefined; ghost.style.display = 'none'; document.body.style.cursor = ''; } });

  /** Drop a dragged slot onto another: copy it there, or with Alt swap the two. */
  function dropSlot(from, target, slot, swap) {
    const sourceItem = variations.find((v) => v.id === from.id);
    if (!sourceItem) return;
    if (sourceItem.inputs !== target.inputs || sourceItem.options.slices !== target.options.slices || sourceItem.options.model !== target.options.model) {
      return fail('Slices can only move between variations made by the same Generate.');
    }
    if (sourceItem === target && from.slot === slot) return;
    const moved = structuredClone(sourceItem.plan[from.slot]);
    if (swap) sourceItem.plan[from.slot] = structuredClone(target.plan[slot]);
    target.plan[slot] = moved;
    if (sourceItem !== target) render(sourceItem);
    rerender(target);
    status(`${swap ? 'Swapped' : 'Copied'} slot ${from.slot + 1} of ${sourceItem.name.replace(/\.wav$/, '').split('_').pop()} ${swap ? 'with' : 'onto'} slot ${slot + 1} of ${target.name.replace(/\.wav$/, '').split('_').pop()}.`);
  }
  $('slot-close').onclick = () => { editing = undefined; $('slot-editor').hidden = true; renderVariations(); };

  $('all').onclick = () => { variations.forEach((v) => { v.selected = true; }); renderVariations(); };
  $('none').onclick = () => { variations.forEach((v) => { v.selected = false; }); renderVariations(); };

  // ---------- hearing it ----------

  /** Play `what` (audio, or a variation, which loops its range) on a loop, or stop it if it is playing. */
  function toggle(id, what) {
    const same = playing?.id === id;
    stop();
    if (same) return;
    restart(id, what);
  }
  function restart(id, what) {
    const data = what.data ?? what;
    const edges = what.plan ? slotEdges(what) : undefined;
    const span = what.region && edges ? [edges[what.region.from], edges[what.region.to + 1]] : [0, data.length];
    if (playing) { try { playing.node.stop(); } catch { /* stopped */ } }
    const ctx = context();
    ctx.resume();
    const node = ctx.createBufferSource();
    node.buffer = E.audioDataToBuffer(ctx, data);
    node.loop = true;
    node.loopStart = span[0] / data.sampleRate;
    node.loopEnd = span[1] / data.sampleRate;
    node.connect(ctx.destination);
    node.start(0, node.loopStart);
    playing = {
      id, node, startedAt: ctx.currentTime, duration: (span[1] - span[0]) / data.sampleRate,
      from: span[0] / data.length, width: (span[1] - span[0]) / data.length,
    };
    showPlaying();
    requestAnimationFrame(moveCursor);
  }
  /** The playhead line over every waveform of whatever is playing (main loop and pool thumbnail). */
  const cursors = [];
  function moveCursor() {
    const canvases = playing ? [...document.querySelectorAll(`canvas[data-play="${CSS.escape(playing.id)}"]`)] : [];
    while (cursors.length < canvases.length) {
      const line = $('cursor').cloneNode();
      line.removeAttribute('id');
      document.body.append(line);
      cursors.push(line);
    }
    const phase = playing ? ((context().currentTime - playing.startedAt) % playing.duration) / playing.duration : 0;
    cursors.forEach((line, k) => {
      const rect = canvases[k]?.getBoundingClientRect();
      if (!rect?.width) { line.style.display = 'none'; return; }
      line.style.display = 'block';
      line.style.left = `${rect.left + (playing.from + phase * playing.width) * rect.width - 1}px`;
      line.style.top = `${rect.top}px`;
      line.style.height = `${rect.height}px`;
    });
    if (playing) requestAnimationFrame(moveCursor);
  }

  /** Bring every play button (main loop, pool, variations) in line with what is playing. */
  function showPlaying() {
    const main = $('play-main');
    const on = !!source && playing?.id === `pool:${source.id}`;
    main.classList.toggle('on', on);
    main.textContent = on ? '■' : '▶';
    main.disabled = !source;
    renderPool();
    renderVariations();
  }
  function stop() {
    if (!playing) return;
    try { playing.node.stop(); } catch { /* already stopped */ }
    playing = undefined;
    showPlaying();
    moveCursor(); // hide the lines
  }
  $('source-wave').onclick = () => source && toggle(`pool:${source.id}`, sound(source));
  $('play-main').onclick = () => source && toggle(`pool:${source.id}`, sound(source));
  // Speed: the main loop at half, normal or double speed (tape style). It plays, draws and chops
  // at that speed, so the variations are made from it too.
  for (const button of document.querySelectorAll('#speed button')) {
    button.onclick = () => {
      if (!source) return;
      const wasPlaying = playing?.id === `pool:${source.id}`;
      source.speed = Number(button.dataset.speed);
      selectLoop(source.id);
      if (wasPlaying) toggle(`pool:${source.id}`, sound(source));
      saveSoon();
    };
  }
  // Closing the window (or LUNA hiding it) stops the sound.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') return;
    stop();
    if (store) { clearTimeout(saveTimer); save(store); }
  });
  addEventListener('keydown', (event) => { if (event.code === 'Space' && event.target === document.body) { event.preventDefault(); stop(); } });

  // ---------- sending to LUNA ----------

  $('send').onclick = guard(async () => {
    const chosen = variations.filter((v) => v.selected);
    if (!session) throw new Error('Open a session in LUNA first.');
    stop();
    const items = chosen.map((v) => {
      const data = exported(v);
      return { name: v.name, wav: E.encodeWav(data), seconds: data.length / data.sampleRate, channels: data.channels.length };
    });
    const stem = source.name.replace(/\.[^.]+$/, '');
    const { track, startTick } = L.sendTarget(session);
    quietUntil = Infinity;
    try {
      await L.sendToLuna(session, items, { trackUid: track?.id, startTick, trackName: `${stem} chops`, progress: status });
    } finally {
      quietUntil = Date.now() + 2000;
    }
    const where = track ? `on ${track.name.value || 'the selected track'}` : 'on a new track (no audio track was selected)';
    let bar;
    try { bar = Luna.formatBarBeat(session.musical.timeline.barBeat(startTick)); } catch { /* tempo map still loading */ }
    status(`Placed ${items.length === 1 ? 'it' : `${items.length} variations, end to end,`} ${where}${bar ? ` at ${bar}` : ''}.`);
  });

  /** What a variation sends: its loop range if it has one, else all of it. */
  function exported(item) {
    if (!item.region) return item.data;
    const edges = slotEdges(item);
    const from = edges[item.region.from], to = edges[item.region.to + 1];
    return { sampleRate: item.data.sampleRate, length: to - from, channels: item.data.channels.map((c) => c.slice(from, to)) };
  }

  function updateButtons() {
    $('generate').disabled = busy || !source;
    $('mashup').disabled = pool.length < 2;
    if (pool.length < 2) $('mashup').checked = false;
    $('send').disabled = busy || !session || !variations.some((v) => v.selected);
    $('use-selected').disabled = busy || !session;
    $('all').disabled = $('none').disabled = !variations.length;
  }

  // ---------- drawing ----------

  /**
   * A waveform, one lane per channel (left on top, right below), with an optional grid:
   * `beats` draws a faint line per beat and a stronger one per bar of four; `slices` (frame
   * positions) draws where the model cuts.
   */
  function drawWave(canvas, data, color, { beats, slices, sliceColor = 'rgba(232,163,61,.85)', highlight, edited, slots, region } = {}) {
    const ratio = devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    canvas.width = width; canvas.height = height;
    const g = canvas.getContext('2d');
    g.clearRect(0, 0, width, height);
    if (!data) return;
    const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const fill = color.startsWith('var(') ? css(color.slice(4, -1)) : color;
    const lanes = Math.min(2, data.channels.length);
    const laneHeight = height / lanes;
    // Grid under the waveform.
    // Edited slots tinted, the slot being edited outlined.
    if (slots) {
      edited?.forEach((on, k) => { if (on) { g.fillStyle = 'rgba(232,163,61,.10)'; g.fillRect((k / slots) * width, 0, width / slots, height); } });
      if (highlight !== undefined) {
        const [a, b] = Array.isArray(highlight) ? highlight : [highlight, highlight];
        g.fillStyle = 'rgba(232,163,61,.22)';
        g.fillRect((a / slots) * width, 0, ((b - a + 1) / slots) * width, height);
      }
    }
    // Grid: bars strongest, then beats, then the chosen subdivision.
    const per = Number($('grid')?.value) || 1; // lines per beat (0.25 = bars only)
    if (beats > 0) {
      const steps = Math.round(beats * Math.max(1, per));
      for (let k = 1; k < steps; k++) {
        const beat = k / Math.max(1, per);
        const bar = Number.isInteger(beat) && beat % 4 === 0;
        if (per < 1 && !bar) continue;
        const onBeat = Number.isInteger(beat);
        const x = Math.round((k / steps) * width);
        g.fillStyle = bar ? 'rgba(240,238,230,.28)' : onBeat ? 'rgba(240,238,230,.13)' : 'rgba(240,238,230,.06)';
        g.fillRect(x, 0, bar ? ratio : Math.max(1, ratio / 2), height);
      }
    }
    // One lane per channel: min and max per column.
    const columns = Math.min(width, 2000);
    const step = data.length / columns;
    const w = width / columns;
    g.fillStyle = fill;
    for (let lane = 0; lane < lanes; lane++) {
      const channel = data.channels[lane];
      const mid = laneHeight * lane + laneHeight / 2;
      const half = laneHeight / 2 - ratio;
      let top = 1e-6;
      for (let i = 0; i < channel.length; i += 64) top = Math.max(top, Math.abs(channel[i]));
      for (let c = 0; c < columns; c++) {
        let lo = 0, hi = 0;
        const from = Math.floor(c * step), to = Math.min(channel.length, Math.floor((c + 1) * step) + 1);
        for (let i = from; i < to; i++) { const v = channel[i]; if (v < lo) lo = v; else if (v > hi) hi = v; }
        const y1 = mid - Math.min(1, hi / top) * half;
        const y2 = mid - Math.max(-1, lo / top) * half;
        g.fillRect(c * w, y1, Math.max(1, w), Math.max(ratio / 2, y2 - y1));
      }
      if (lanes > 1 && lane === 0) { g.fillStyle = 'rgba(240,238,230,.12)'; g.fillRect(0, laneHeight - ratio / 2, width, ratio / 2); g.fillStyle = fill; }
    }
    // Outside a loop range: dimmed, with the range's edges marked.
    if (region && slots) {
      const x1 = (region.from / slots) * width, x2 = ((region.to + 1) / slots) * width;
      g.fillStyle = 'rgba(13,12,17,.62)';
      g.fillRect(0, 0, x1, height);
      g.fillRect(x2, 0, width - x2, height);
      g.fillStyle = '#f0eee6';
      g.fillRect(x1, 0, 2 * ratio, height);
      g.fillRect(x2 - 2 * ratio, 0, 2 * ratio, height);
    }
    // Slice lines over it.
    if (slices?.length) {
      g.fillStyle = sliceColor;
      for (const frame of slices) {
        if (frame <= 0 || frame >= data.length) continue;
        g.fillRect(Math.round((frame / data.length) * width), 0, Math.max(1, ratio), height);
      }
    }
  }
  /** The main loop with its beat grid and the current model's slices. */
  function drawMain() {
    if (!source) return drawWave($('source-wave'), null);
    let slices;
    try { slices = E.sliceStarts(sound(source), Number($('slices').value), $('model').value); } catch { slices = undefined; }
    $('source-wave').dataset.play = `pool:${source.id}`;
    drawWave($('source-wave'), sound(source), 'var(--blue)', { beats: source.beats, slices });
  }
  addEventListener('resize', () => { drawMain(); renderPool(); renderVariations(); });

  // ---------- saving with the session ----------
  // Everything is kept in the LUNA session (session storage), so it reopens with the session:
  // the pool (where each loop came from, not its audio), the settings, and every variation as
  // its plan and edits. Loops loaded with Choose file can't be read again (the page is never
  // told where they live), so they are left out.

  const RECORD = 'state';
  const FIELD = 'v1';
  const SETTINGS = ['follow', 'bpm', 'grid', 'model', 'slices', 'count', 'seed', 'character', 'glitch', 'mashup', 'follow-selection'];
  let store;
  let restoring = false;
  let saveTimer;
  function saveSoon() {
    if (restoring || !store) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save(store), 800);
  }
  function snapshot() {
    const settings = Object.fromEntries(SETTINGS.map((id) => [id, $(id).type === 'checkbox' ? $(id).checked : $(id).value]));
    const kept = pool.filter((item) => item.path);
    const keys = new Set(kept.map((item) => item.key));
    return {
      settings,
      main: source?.key,
      pool: kept.map(({ key, name, beats, included, path, startNs, stopNs, startTick, clipId, speed }) => ({ key, name, beats, included, path, startNs, stopNs, startTick, clipId, speed })),
      variations: variations
        .filter((v) => v.recipe.members.every((m) => keys.has(m.key)))
        .map(({ id, name, seed, selected, beats, recipe, options, plan, original, from, target, region }) => ({ id, name, seed, selected, beats, recipe, options, plan, original, from, target, region })),
    };
  }
  async function save(target) {
    try {
      const value = snapshot();
      if (target.value(RECORD, FIELD).value === undefined) await target.add(RECORD, FIELD, value);
      else await target.set(RECORD, FIELD, value);
    } catch (error) {
      if (error?.code === 'uasrv.invalid_object') status('This LUNA can\'t keep BreakChopper\'s work in the session (it needs session storage).', true);
    }
  }
  /** Open a session's saved BreakChopper work, replacing what is loaded. */
  async function restore() {
    const state = store?.value(RECORD, FIELD).value;
    pool = []; variations = []; source = undefined; editing = undefined; inputCache.clear();
    $('slot-editor').hidden = true;
    if (!state) { renderPool(); renderVariations(); drawMain(); showPlaying(); return; }
    restoring = true;
    try {
      for (const [id, value] of Object.entries(state.settings ?? {})) {
        if (!$(id)) continue;
        if ($(id).type === 'checkbox') $(id).checked = !!value; else $(id).value = String(value);
      }
      $('model').onchange();
      const missing = [];
      for (const saved of state.pool ?? []) {
        try {
          const read = await readPath(saved.path, saved);
          pool.push({ ...read, key: saved.key, name: saved.name, beats: saved.beats, included: saved.included, speed: saved.speed ?? 1, detected: L.detectTempo(read.data), id: `${Date.now()}-${pool.length}` });
        } catch { missing.push(saved.name); }
      }
      const main = pool.find((item) => item.key === state.main) ?? pool[0];
      if (main) selectLoop(main.id);
      for (const saved of state.variations ?? []) {
        try {
          const inputs = inputsFor(saved.recipe);
          const item = { ...saved, inputs, sliceTotal: E.sliceCount(inputs, saved.options) };
          render(item);
          variations.push(item);
        } catch { /* its loops did not come back */ }
      }
      renderPool();
      renderVariations();
      showTempo();
      status(`Reopened BreakChopper's work in this session: ${pool.length} ${pool.length === 1 ? 'loop' : 'loops'}, ${variations.length} variations.${missing.length ? ` Couldn't find: ${missing.join(', ')}.` : ''}`);
    } finally {
      restoring = false;
    }
  }
  // Settings changes are saved too.
  for (const id of SETTINGS) $(id).addEventListener('change', () => saveSoon());

  // ---------- LUNA ----------

  async function connect() {
    for (let i = 0; i < 40 && !luna; i++) {
      try { luna = await Luna.connect(); } catch { await new Promise((resolve) => setTimeout(resolve, 3000)); }
    }
    if (!luna) { status('Could not connect to LUNA.', true); return; }
    Luna.bindShortcuts?.(luna);
    let gen = 0;
    let off = () => {};
    const bind = async () => {
      const mine = ++gen;
      const current = luna.sessions.current();
      if (current && current.uid === session?.uid) return; // same session: nothing to reopen
      off(); off = () => {};
      if (store) { clearTimeout(saveTimer); await save(store); }
      store = undefined;
      session = undefined;
      updateButtons();
      if (!current) { status('Open a session in LUNA to use its tempo and send chops back.'); return; }
      await current.ready().catch(() => undefined);
      if (mine !== gen) return;
      session = current;
      const ctx = session.context;
      const offs = [session.musical.timeline.onChange(showTempo),
        ctx.selectionPlaylists.onChange(selectionChanged), ctx.selectionStart.onChange(selectionChanged), ctx.selectionStop.onChange(selectionChanged)];
      off = () => offs.forEach((o) => o());
      showTempo();
      try {
        await session.storage.load();
        const next = session.storage.context(L.ADD_ON_ID);
        await next.load().catch(() => undefined);
        if (mine !== gen) return;
        store = next;
        await restore();
      } catch { store = undefined; }
      if (!source) status('Click a clip in LUNA\'s timeline, or drag a loop in from Finder.');
    };
    await luna.sessions.ready().catch(() => undefined);
    luna.sessions.focused.onChange(bind);
    luna.sessions.items.onChange(bind);
    await bind();
    // Follow the playhead's tempo while no session clip is loaded.
    setInterval(() => { if ($('follow').checked && document.visibilityState === 'visible') showTempo(); }, 1000);
  }
  updateButtons();
  showTempo();
  connect();
})();
