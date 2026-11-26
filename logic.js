// BreakChopper for LUNA: the LUNA side, no DOM. Classic script: sets globalThis.BreakChopperLuna.
(() => {
  const ADD_ON_ID = 'com.eventfieldaudio.breakchopper.luna';
  const AUDIO = /\.(wav|wave|aif|aiff|aifc|mp3|m4a|flac|ogg|oga|opus)$/i;

  /** The loop length in beats a file most likely is, at a tempo: the nearest of 1 to 64, by ratio. */
  function guessBeats(seconds, bpm) {
    if (!(seconds > 0) || !(bpm > 0)) return 8;
    const raw = seconds * bpm / 60;
    const choices = [1, 2, 4, 8, 12, 16, 24, 32, 48, 64];
    return choices.reduce((best, n) => (Math.abs(Math.log(n / raw)) < Math.abs(Math.log(best / raw)) ? n : best), 8);
  }

  /**
   * A loop's own tempo, from its audio: the whole number of beats (and so the tempo) whose
   * pulse best matches the loop's onsets. It builds an onset curve (rises in loudness), then for
   * each beat count that gives 60-200 BPM scores how strongly the curve repeats at one beat,
   * half a beat and two beats, weighted towards tempos near 120 BPM and towards 4, 8, 16 beats.
   * Returns { beats, bpm, confidence 0-1 }, or undefined for audio too short to judge.
   */
  function detectTempo(data) {
    const seconds = data.length / data.sampleRate;
    if (!(seconds > 0.4)) return undefined;
    const hop = Math.max(64, Math.round(data.sampleRate / 200)); // ~5 ms frames
    const frames = Math.floor(data.length / hop);
    const energy = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      let sum = 0;
      for (const channel of data.channels) for (let i = f * hop, end = i + hop; i < end; i++) sum += channel[i] * channel[i];
      energy[f] = Math.log1p(1000 * sum / hop / data.channels.length);
    }
    const onset = new Float32Array(frames);
    for (let f = 1; f < frames; f++) onset[f] = Math.max(0, energy[f] - energy[f - 1]);
    let mean = 0;
    for (const v of onset) mean += v;
    mean /= frames;
    for (let f = 0; f < frames; f++) onset[f] -= mean;
    // Circular autocorrelation: the loop repeats, so its end leads back into its start.
    const corr = (lag) => {
      const l = ((Math.round(lag) % frames) + frames) % frames;
      let sum = 0;
      for (let f = 0; f < frames; f++) sum += onset[f] * onset[(f + l) % frames];
      return sum;
    };
    const zero = corr(0) || 1;
    let best;
    const scores = [];
    for (let beats = 1; beats <= 128; beats++) {
      const bpm = (60 * beats) / seconds;
      if (bpm < 60 || bpm > 200) continue;
      const lag = frames / beats;
      // How strongly the onsets repeat at one beat (and half a beat, and two beats)...
      const strength = Math.max(0, (corr(lag) + 0.5 * corr(lag / 2) + 0.5 * corr(lag * 2)) / zero);
      // ...weighted towards tempos near 120 BPM, as an even pulse repeats at half and double
      // speed too, and towards whole bars (4, 8, 16 beats).
      const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.55) ** 2);
      const bars = [4, 8, 16, 32, 64].includes(beats) ? 1.12 : beats % 2 ? 0.85 : 1;
      const score = strength * prior * bars;
      scores.push(score);
      if (!best || score > best.score) best = { beats, bpm, score };
    }
    if (!best) return undefined;
    const sorted = scores.sort((x, y) => y - x);
    const confidence = sorted[0] > 0 ? Math.max(0, Math.min(1, (sorted[0] - (sorted[1] ?? 0)) / sorted[0] * 2)) : 0;
    return { beats: best.beats, bpm: Math.round(best.bpm * 100) / 100, confidence };
  }

  /** The session's tempo at a tick, or undefined while LUNA is still loading its tempo map. */
  function sessionTempo(session, tick = 0) {
    try {
      const bpm = session?.musical?.timeline?.tempoAt(Math.max(0, Math.round(tick)));
      return Number.isFinite(bpm) && bpm > 0 ? bpm : undefined;
    } catch {
      return undefined; // SDK 3.1.2 throws `unavailable` until the tempo map has loaded
    }
  }

  /**
   * The audio clip selected in LUNA: on a selected track's playlist, under the selection
   * (the one at its start when several are). Undefined when nothing suitable is selected.
   */
  async function selectedClip(session) {
    const context = session.context;
    const start = context.selectionStart.value;
    const stop = context.selectionStop.value;
    const lanes = context.selectionPlaylists.value ?? [];
    const found = [];
    for (const uid of lanes) {
      const lane = session.playlists.byId(uid);
      if (!lane) continue;
      await lane.clips.load?.();
      for (const clip of lane.clips.items) {
        if (clip.clipType?.value && clip.clipType.value !== 'audio') continue;
        const a = clip.start.value;
        const b = clip.stop.value;
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        if (start == null || stop == null || (a < stop && b > start)) found.push(clip);
      }
    }
    if (!found.length) return undefined;
    return found.find((clip) => start != null && clip.start.value <= start && clip.stop.value > start) ?? found[0];
  }

  /** Where a clip's audio lives on disk, and which part of the file it plays. */
  async function clipSource(session, clip) {
    // LUNA sends the session's file list on first use: wait for it (and for a file just
    // recorded or imported to join it) rather than fail on the first click.
    const sources = await session.loadSources();
    let audio = Luna.clipAudio(clip, session.sources ?? sources);
    for (let i = 0; !audio && i < 50; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      audio = Luna.clipAudio(clip, session.sources ?? sources);
    }
    if (!audio) throw new Error('LUNA has not listed this clip\'s audio file. If it was just recorded, try again in a moment.');
    const path = session.sourcePath(audio.source) ?? (await audio.source.filePath());
    if (!path) throw new Error('LUNA did not say where this clip\'s audio file is.');
    return {
      path, startNs: audio.startNs, stopNs: audio.stopNs,
      name: clip.name.value || audio.source.displayName?.value || 'Clip',
      startTick: clip.start.value,
    };
  }

  /** A URL the page can fetch a file on disk from (LUNA serves it to this Add On only). */
  function mediaUrl(luna, path) {
    return luna.gui.serveMediaFile(ADD_ON_ID, path);
  }

  /** Cut decoded audio to a clip's part of its file. */
  function cropToClip(data, startNs, stopNs) {
    if (!Number.isFinite(startNs) || !Number.isFinite(stopNs)) return data;
    const from = Math.max(0, Math.min(data.length, Math.round(startNs / 1e9 * data.sampleRate)));
    const to = Math.max(from + 1, Math.min(data.length, Math.round(stopNs / 1e9 * data.sampleRate)));
    if (from === 0 && to === data.length) return data;
    return { sampleRate: data.sampleRate, length: to - from, channels: data.channels.map((c) => c.slice(from, to)) };
  }

  /** Wait up to 5 s for LUNA to list something a command just made. */
  async function until(find, what) {
    for (let i = 0; i < 100; i++) {
      const found = find();
      if (found) return found;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`LUNA did not list ${what}.`);
  }

  /**
   * Where a send goes: the selected audio track (or a new one) at LUNA's cursor, which is the
   * start of the timeline selection, or the playhead when nothing is selected.
   */
  function sendTarget(session) {
    const context = session.context;
    const ids = [...(context.selectionTracks.value ?? []), context.lastSelectedTrack.value].filter(Boolean);
    const track = ids.map((id) => session.tracks.byId(id)).find((t) => t && (t.trackType?.value ?? 'audio') === 'audio');
    const start = context.selectionStart.value;
    const startTick = Number.isFinite(start) ? start : (session.transport?.tick ?? 0);
    return { track, startTick: Math.max(0, Math.round(startTick)) };
  }

  /**
   * Put variations into LUNA one after another from `startTick`, on `trackUid` or, without
   * one, on a new track. One undo step. `items`: [{ name, wav (Blob or bytes), seconds, channels }].
   */
  async function sendToLuna(session, items, { trackUid, startTick = 0, trackName = 'BreakChopper', progress = () => {} } = {}) {
    if (!items.length) throw new Error('Select at least one variation.');
    const timeline = session.musical.timeline;
    const sources = [];
    for (const [index, item] of items.entries()) {
      progress(`Copying ${item.name} into the session (${index + 1} of ${items.length})…`);
      sources.push(await session.uploadFile({ bytes: item.wav, name: item.name }));
    }
    let target = trackUid;
    await session.transaction('BreakChopper', async () => {
      if (!target) {
        progress('Making a track…');
        const stereo = items.some((item) => item.channels > 1);
        const reply = await session.newTrack({ name: trackName, trackType: 'audio', stemFormat: stereo ? 'stereo' : 'mono' });
        const created = Array.isArray(reply) ? reply[0] : reply; // SDK 3.1.2 returns Track[]
        target = created?.id ?? created?.uid ?? created?.track_uid;
        if (!target) throw new Error('LUNA did not return the new track.');
      }
      let at = Math.max(0, Math.round(startTick));
      for (const [index, item] of items.entries()) {
        progress(`Placing ${index + 1} of ${items.length}…`);
        const source = sources[index];
        const stopTick = Math.max(at + 1, Math.round(timeline.tickAtSeconds(timeline.seconds(at) + item.seconds)));
        const length = Number(source.length.value);
        await session.insertClip({
          trackUid: target, clipType: 'audio', sourceUid: source.id, name: item.name.replace(/\.wav$/i, ''),
          startTick: at, stopTick,
          sourceStartNs: 0, sourceStopNs: Number.isFinite(length) && length > 0 ? length : Math.round(item.seconds * 1e9),
        });
        at = stopTick;
      }
    });
    return target;
  }

  globalThis.BreakChopperLuna = {
    ADD_ON_ID, AUDIO, guessBeats, detectTempo, sessionTempo, selectedClip, clipSource, mediaUrl, cropToClip, sendTarget, sendToLuna,
  };
})();
