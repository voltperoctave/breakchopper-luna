import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const Luna = runInNewContext(read('../vendor/luna.global.js') + '\nLuna', {
  console, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, Blob, File, setTimeout, clearTimeout, queueMicrotask,
  atob, btoa, structuredClone, performance,
});
globalThis.Luna = Luna;
await import('../engine.js');
await import('../logic.js');
const E = globalThis.BreakChopperEngine;
const L = globalThis.BreakChopperLuna;

function loop(seconds = 2, rate = 48000) {
  const channel = new Float32Array(Math.round(seconds * rate));
  for (let i = 0; i < channel.length; i++) { const beat = i % (rate / 2); channel[i] = beat < 180 ? Math.sin(i * 0.17) * (1 - beat / 180) : 0; }
  return { channels: [channel, channel.slice()], sampleRate: rate, length: channel.length };
}

test('the engine makes a variation as long as the loop, and retimes it to a new tempo', () => {
  const source = loop();
  const out = E.generateVariation([source], { slices: 16, model: 'Grid', seed: 7, character: 0.55, glitchAmount: 0.3, targetLength: source.length });
  assert.equal(out.length, source.length);
  assert.equal(out.channels.length, 2);
  const faster = E.retimeAudio(out, true, 120, 150);
  assert.equal(faster.length, Math.round(source.length * 120 / 150));
  assert.equal(E.retimeAudio(out, true, 120, 120), out);
});

test('mashes up loops at different tempos once they are stretched to the main loop', () => {
  const main = loop(2);          // 2 s, 4 beats: 120 BPM
  const slow = loop(2.4);        // 2.4 s, 4 beats: 100 BPM
  const aligned = E.timeStretchAudio(slow, Math.round(slow.length * 100 / 120));
  assert.equal(aligned.length, main.length);
  const out = E.generateVariation([main, aligned], { slices: 8, model: 'Cage', seed: 3, character: 0.5, glitchAmount: 0.3, targetLength: main.length });
  assert.equal(out.length, main.length);
  assert.ok(out.channels[0].some((v) => v !== 0));
});

test('a hand-edited slot renders, and an unedited plan matches generateVariation', () => {
  const source = loop();
  const options = { slices: 8, model: 'Alphex', seed: 42, character: 0.8, glitchAmount: 0.3, targetLength: source.length };
  const plan = E.planVariation([source], options);
  assert.equal(plan.length, 8);
  assert.deepEqual(E.renderPlan([source], options, plan).channels[0], E.generateVariation([source], options).channels[0]);
  const edited = structuredClone(plan);
  edited[3] = { sliceIndex: 0, treatment: { gain: 1, mute: false, pitchRatio: 2 ** (7 / 12), retriggers: 2, reverse: true } };
  const out = E.renderPlan([source], options, edited);
  assert.equal(out.length, source.length);
  assert.notDeepEqual(out.channels[0], E.renderPlan([source], options, plan).channels[0]);
  assert.equal(E.sliceCount([source], options), 8);
});

test('guesses the loop length in beats from its duration and the tempo', () => {
  assert.equal(L.guessBeats(4, 120), 8);
  assert.equal(L.guessBeats(2.05, 120), 4);
  assert.equal(L.guessBeats(8.1, 120), 16);
  assert.equal(L.guessBeats(0, 120), 8);
});

test('detects a loop\'s tempo from its hits', () => {
  const rate = 44100;
  const make = (bpm, beats, perBeat = 1) => {
    const length = Math.round((beats * 60 / bpm) * rate);
    const channel = new Float32Array(length);
    const step = (60 / bpm / perBeat) * rate;
    for (let k = 0; k * step < length; k++) {
      const at = Math.round(k * step), loud = k % perBeat === 0 ? 1 : 0.45;
      for (let i = 0; i < 1500 && at + i < length; i++) channel[at + i] += loud * Math.sin(i * 0.2) * Math.exp(-i / 300);
    }
    return { channels: [channel], sampleRate: rate, length };
  };
  assert.deepEqual(pick(L.detectTempo(make(120, 8))), { beats: 8, bpm: 120 });
  assert.deepEqual(pick(L.detectTempo(make(92, 16, 2))), { beats: 16, bpm: 92 });
  assert.deepEqual(pick(L.detectTempo(make(140, 8, 2))), { beats: 8, bpm: 140 });
  assert.equal(L.detectTempo({ channels: [new Float32Array(100)], sampleRate: rate, length: 100 }), undefined);
});
const pick = (t) => t && { beats: t.beats, bpm: Math.round(t.bpm) };

test('cuts decoded audio to the part of the file a clip plays', () => {
  const data = loop(2);
  const cut = L.cropToClip(data, 0.5e9, 1.5e9);
  assert.equal(cut.length, 48000);
  assert.equal(cut.channels[0][0], data.channels[0][24000]);
  assert.equal(L.cropToClip(data, undefined, undefined), data);
});

test('reads the session tempo, and places variations end to end at the cursor on the selected track', async () => {
  const engine = new Luna.MockEngine();
  engine.addSession('s1', { name: 'Chops', focused: true });
  engine.addTrack('s1', 'drums', { trackType: 'audio', name: 'Drums' });
  const luna = await Luna.connect({ port_: engine.port() });
  try {
    await luna.sessions.ready();
    const session = luna.sessions.current();
    await session.ready();
    assert.equal(L.sessionTempo(session, 0), 120);
    const copy = session.uploadFile.bind(session);
    session.uploadFile = async (input) => {
      const source = await copy(input);
      engine.setValue(source.path, 'length', 2e9);
      await engine.settled();
      return source;
    };
    const bar = 4 * Luna.TICKS_PER_BEAT;
    const items = [1, 2].map((n) => ({ name: `loop_bchop_grid0${n}.wav`, wav: E.encodeWav(loop()), seconds: 2, channels: 2 }));

    // A click on the Drums track at bar 3.
    session.context.selectionTracks.set(['drums']);
    session.context.selectionStart.set(2 * bar);
    session.context.selectionStop.set(2 * bar);
    await luna.settled();
    const target = L.sendTarget(session);
    assert.equal(target.track?.id, 'drums');
    assert.equal(target.startTick, 2 * bar);
    const placed = await L.sendToLuna(session, items, { trackUid: target.track.id, startTick: target.startTick });
    await engine.settled();
    await luna.settled();
    assert.equal(placed, 'drums');
    const inserts = engine.requests.filter((request) => request.path.endsWith('/insert_clip'));
    assert.deepEqual(Array.from(inserts, (r) => [r.data.start, r.data.stop]), [[2 * bar, 3 * bar], [3 * bar, 4 * bar]]); // 2 s at 120 BPM = 1 bar each
    assert.equal(engine.requests.filter((request) => request.path.endsWith('/new_track')).length, 0);
    assert.deepEqual(Array.from(engine.transactions), ['begin', 'commit']);

    // Nothing selected: a new track at the playhead.
    session.context.selectionTracks.set([]);
    session.context.lastSelectedTrack.set(null);
    session.context.selectionStart.set(null);
    await luna.settled();
    const fresh = L.sendTarget(session);
    assert.equal(fresh.track, undefined);
    const made = await L.sendToLuna(session, items.slice(0, 1), { startTick: fresh.startTick, trackName: 'loop chops' });
    await engine.settled();
    await luna.settled();
    assert.equal(session.tracks.byId(made)?.name.value, 'loop chops');

    // Clicking a clip selects it for Follow LUNA selection.
    const lane = session.playlistFor(session.tracks.byId('drums'));
    session.context.selectionPlaylists.set([lane.id]);
    session.context.selectionStart.set(3 * bar);
    session.context.selectionStop.set(4 * bar);
    await luna.settled();
    const clip = await L.selectedClip(session);
    assert.equal(clip?.name.value, 'loop_bchop_grid02');
  } finally {
    await luna.close();
  }
});
