// Generated from src/engine.ts by tools/build-engine.mjs. Do not edit.
(() => {
class SeededRandom {
    state;
    constructor(seed) {
        this.state = seed >>> 0 || 0x6d2b79f5;
    }
    next() {
        let value = (this.state += 0x6d2b79f5);
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    }
    int(min, max) {
        return min + Math.floor(this.next() * (max - min + 1));
    }
    chance(probability) {
        return this.next() < probability;
    }
}
function seedFromText(value) {
    if (!value.trim()) {
        return (Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0;
    }
    const numeric = Number(value);
    if (Number.isFinite(numeric))
        return numeric >>> 0;
    let hash = 2166136261;
    for (const character of value) {
        hash ^= character.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}
function audioBufferToData(buffer) {
    return {
        channels: Array.from({ length: buffer.numberOfChannels }, (_, channel) => new Float32Array(buffer.getChannelData(channel))),
        sampleRate: buffer.sampleRate,
        length: buffer.length,
    };
}
function audioDataToBuffer(context, data) {
    const buffer = context.createBuffer(data.channels.length, data.length, data.sampleRate);
    data.channels.forEach((channel, index) => {
        buffer.getChannelData(index).set(channel);
    });
    return buffer;
}
function waveformPeaks(data, pointCount = 900) {
    const channel = data.channels[0];
    if (!channel?.length)
        return [];
    const bucketSize = Math.max(1, Math.floor(channel.length / pointCount));
    const peaks = [];
    for (let start = 0; start < channel.length; start += bucketSize) {
        const end = Math.min(channel.length, start + bucketSize);
        let positive = 0;
        let negative = 0;
        for (let frame = start; frame < end; frame += 1) {
            positive = Math.max(positive, channel[frame]);
            negative = Math.min(negative, channel[frame]);
        }
        peaks.push(Math.max(positive, Math.abs(negative)));
    }
    return peaks;
}
/**
 * The choices a variation is made of, one per output slot, without rendering it: which
 * slice plays in each slot and its treatment (gain, mute, pitch, retriggers, reverse).
 * The same seed gives the same plan. (Split out for BreakChopper for LUNA, so a slot can be
 * edited by hand and the variation rendered again; generateVariation is plan then render.)
 */
function planVariation(sources, options) {
    if (!sources.length)
        throw new Error("No source audio loaded.");
    const random = new SeededRandom(options.seed);
    const targetLength = Math.max(1, options.targetLength);
    const sliceCount = sources.flatMap((source) => makeSlices(source, options.slices, options.model)).length;
    const slotCount = Math.max(4, Math.min(options.slices, targetLength));
    const character = clampUnit(options.character);
    const plan = [];
    let previousIndex = 0;
    for (let step = 0; step < slotCount && sliceCount; step += 1) {
        const sliceIndex = chooseSliceIndex(options.model, step, previousIndex, sliceCount, slotCount, character, random);
        const treatment = chooseSlotTreatment(options.model, step, character, options.glitchAmount, random);
        plan.push({ sliceIndex, treatment });
        previousIndex = sliceIndex;
    }
    return plan;
}
/** Render a plan (from planVariation, edited or not) into audio. */
function renderPlan(sources, options, plan) {
    if (!sources.length)
        throw new Error("No source audio loaded.");
    const targetLength = Math.max(1, options.targetLength);
    const outputChannels = Math.max(1, ...sources.map((source) => source.channels.length));
    const slices = sources.flatMap((source) => makeSlices(source, options.slices, options.model));
    const output = Array.from({ length: outputChannels }, () => new Float32Array(targetLength));
    const slotCount = plan.length;
    for (let step = 0; step < slotCount && slices.length; step += 1) {
        const writePosition = Math.floor((step * targetLength) / slotCount);
        const writeEnd = Math.floor(((step + 1) * targetLength) / slotCount);
        const slotLength = Math.max(1, writeEnd - writePosition);
        const slice = slices[Math.max(0, Math.min(slices.length - 1, plan[step].sliceIndex))];
        const treatment = plan[step].treatment;
        for (let channel = 0; channel < outputChannels; channel += 1) {
            const sourceChannel = slice.source.channels[Math.min(channel, slice.source.channels.length - 1)];
            const destination = output[channel];
            for (let offset = 0; offset < slotLength; offset += 1) {
                destination[writePosition + offset] = treatment.mute
                    ? 0
                    : readSliceSample(sourceChannel, slice, offset, slotLength, treatment);
            }
            applyEdgeFade(destination, writePosition, slotLength, slice.source.sampleRate);
        }
    }
    normalize(output);
    return {
        channels: output,
        sampleRate: sources[0].sampleRate,
        length: targetLength,
    };
}
/** How many slices the sources make: the range of a slot's sliceIndex. */
function sliceCount(sources, options) {
    return sources.flatMap((source) => makeSlices(source, options.slices, options.model)).length;
}
function generateVariation(sources, options) {
    return renderPlan(sources, options, planVariation(sources, options));
}
function makeSlices(source, requestedCount, model) {
    const count = Math.max(4, Math.min(requestedCount, source.length));
    const starts = model === "Transient"
        ? transientStarts(source.channels[0], count)
        : gridStarts(source.length, count);
    return starts.slice(0, -1).flatMap((start, index) => {
        const end = starts[index + 1];
        return end > start ? [{ source, start, end }] : [];
    });
}
function gridStarts(totalFrames, count) {
    return Array.from({ length: count + 1 }, (_, index) => Math.floor((index * totalFrames) / count));
}
function transientStarts(channel, count) {
    const windowSize = Math.max(128, Math.floor(channel.length / (count * 10)));
    const minimumDistance = Math.max(windowSize, Math.floor(channel.length / (count * 2.2)));
    const candidates = [];
    let previousEnergy = 0;
    for (let start = 0; start < channel.length; start += windowSize) {
        const end = Math.min(channel.length, start + windowSize);
        let energy = 0;
        for (let frame = start; frame < end; frame += 1) {
            energy += Math.abs(channel[frame]);
        }
        energy /= Math.max(1, end - start);
        candidates.push({
            frame: start,
            score: Math.max(0, energy - previousEnergy * 0.72),
        });
        previousEnergy = energy;
    }
    const selected = [0];
    for (const candidate of candidates.sort((a, b) => b.score - a.score)) {
        if (selected.length >= count)
            break;
        if (candidate.frame > 0 &&
            candidate.frame < channel.length &&
            selected.every((frame) => Math.abs(frame - candidate.frame) >= minimumDistance)) {
            selected.push(candidate.frame);
        }
    }
    while (selected.length < count) {
        selected.push(Math.floor((selected.length * channel.length) / count));
    }
    return [...new Set([...selected, channel.length])].sort((a, b) => a - b);
}
function chooseSliceIndex(model, step, previous, count, slotCount, character, random) {
    if (count <= 1)
        return 0;
    if (step === 0)
        return 0;
    const canonical = modulo(step, count);
    const phrasePosition = step / Math.max(1, slotCount - 1);
    switch (model) {
        case "Grid":
        case "Glitch":
            return random.int(0, count - 1);
        case "Transient":
            return step % 4 === 0 || random.chance(0.72)
                ? canonical
                : modulo(canonical + random.int(-2, 2), count);
        case "Cage": {
            if (step % 4 === 0 && random.chance(1 - character * 0.2)) {
                return canonical;
            }
            if (!random.chance(character * 0.72))
                return canonical;
            if (random.chance(0.48))
                return previous;
            return random.chance(0.55)
                ? random.int(0, count - 1)
                : modulo(canonical + random.int(-4, 4), count);
        }
        case "Xenakis": {
            const density = 0.15 +
                0.85 * Math.pow(Math.sin(Math.PI * phrasePosition), 2);
            if (step % 4 === 0 &&
                random.chance(1 - character * density * 0.35)) {
                return canonical;
            }
            if (!random.chance(character * (0.35 + density * 0.58))) {
                return canonical;
            }
            if (random.chance(character * density * 0.16)) {
                return random.int(0, count - 1);
            }
            const spreadScale = 1 + Math.round(character * (2 + density * 5));
            const spread = Math.round((random.next() + random.next() + random.next() - 1.5) * spreadScale);
            const centre = density > 0.58 && random.chance(0.62)
                ? previous
                : canonical;
            return modulo(centre + spread, count);
        }
        case "Alphex": {
            if (step % 4 === 0 && random.chance(1 - character * 0.24)) {
                return canonical;
            }
            if (!random.chance(character * 0.76))
                return canonical;
            const choice = random.next();
            if (choice < 0.43)
                return previous;
            if (choice < 0.82) {
                return modulo(canonical + (random.chance(0.5) ? -1 : 1), count);
            }
            return random.chance(0.64)
                ? modulo(previous + random.int(-2, 2), count)
                : random.int(0, count - 1);
        }
        case "Autacker": {
            const offsets = [0, 2, -1, 3, 0, -2, 4, 1];
            const cycle = Math.floor(step / offsets.length);
            const rotation = Math.round(character * (cycle % 3));
            const offset = Math.round(offsets[step % offsets.length] * character);
            if (character > 0.72 && cycle % 2 === 1 && step % 4 !== 0) {
                return modulo(count - 1 - canonical + rotation + offset, count);
            }
            return modulo(canonical + rotation + offset, count);
        }
        case "Broad Camera": {
            if (step % 4 === 0 && random.chance(1 - character * 0.12)) {
                return canonical;
            }
            if (!random.chance(character * 0.54))
                return canonical;
            if (step >= 4 && random.chance(0.58)) {
                return modulo(canonical - 4, count);
            }
            return random.chance(0.62)
                ? previous
                : modulo(canonical + (random.chance(0.5) ? -1 : 1), count);
        }
        case "Sachet": {
            const phraseStep = step % 8;
            if (phraseStep < 4)
                return canonical;
            const build = (phraseStep - 3) / 4;
            if (!random.chance(character * build * 0.92))
                return canonical;
            if (phraseStep >= 6 && random.chance(0.58)) {
                return modulo(canonical - (random.chance(0.5) ? 2 : 4), count);
            }
            return modulo(canonical + (random.chance(0.5) ? -1 : 1), count);
        }
    }
}
function chooseSlotTreatment(model, step, character, glitchAmount, random) {
    const unchanged = defaultSlotTreatment();
    if (step === 0)
        return unchanged;
    switch (model) {
        case "Cage":
            return random.chance(character * 0.22)
                ? { ...unchanged, mute: true }
                : unchanged;
        case "Alphex": {
            const retrigger = random.chance(character * 0.34);
            const reverse = random.chance(character * 0.13);
            const pitch = random.chance(character * 0.16);
            return {
                ...unchanged,
                reverse,
                retriggers: retrigger ? random.int(2, character > 0.72 ? 4 : 3) : 1,
                pitchRatio: pitch ? choosePitchRatio(random, [-5, -3, 3, 5, 7]) : 1,
            };
        }
        case "Broad Camera":
            return {
                ...unchanged,
                gain: random.chance(character * 0.24) ? 0.72 : 1,
                reverse: random.chance(character * 0.11),
            };
        case "Sachet": {
            const phraseStep = step % 8;
            const build = phraseStep >= 4 ? (phraseStep - 3) / 4 : 0;
            return random.chance(character * build * 0.3)
                ? { ...unchanged, retriggers: 2 }
                : unchanged;
        }
        case "Glitch":
            return chooseGlitchTreatment(glitchAmount, random);
        case "Grid":
        case "Transient":
        case "Xenakis":
        case "Autacker":
            return unchanged;
    }
}
function defaultSlotTreatment() {
    return {
        gain: 1,
        mute: false,
        pitchRatio: 1,
        retriggers: 1,
        reverse: false,
    };
}
function chooseGlitchTreatment(amount, random) {
    const unchanged = defaultSlotTreatment();
    const probability = clampUnit(amount);
    if (!random.chance(probability)) {
        return unchanged;
    }
    if (random.chance(0.4)) {
        return { ...unchanged, reverse: true };
    }
    return {
        ...unchanged,
        pitchRatio: choosePitchRatio(random, [-7, -5, -3, 3, 5, 7]),
    };
}
function choosePitchRatio(random, semitones) {
    const shift = semitones[random.int(0, semitones.length - 1)];
    return Math.pow(2, shift / 12);
}
function readSliceSample(channel, slice, outputOffset, outputLength, treatment) {
    const length = Math.max(1, slice.end - slice.start);
    const slotPhase = outputOffset / Math.max(1, outputLength);
    const retriggerPhase = moduloFloat(slotPhase * treatment.retriggers, 1);
    const wrapped = moduloFloat(retriggerPhase * length * treatment.pitchRatio, length);
    const lower = Math.floor(wrapped);
    const upper = (lower + 1) % length;
    const fraction = wrapped - lower;
    const lowerFrame = treatment.reverse
        ? slice.end - 1 - lower
        : slice.start + lower;
    const upperFrame = treatment.reverse
        ? slice.end - 1 - upper
        : slice.start + upper;
    const first = channel[lowerFrame] ?? 0;
    const second = channel[upperFrame] ?? 0;
    const retriggerEnvelope = treatment.retriggers > 1
        ? Math.min(1, retriggerPhase / 0.035, (1 - retriggerPhase) / 0.035)
        : 1;
    return ((first + (second - first) * fraction) *
        treatment.gain *
        retriggerEnvelope);
}
function applyEdgeFade(channel, start, length, sampleRate) {
    const fadeFrames = Math.min(Math.floor(sampleRate * 0.003), Math.floor(length / 2));
    for (let frame = 0; frame < fadeFrames; frame += 1) {
        const gain = frame / Math.max(1, fadeFrames);
        channel[start + frame] *= gain;
        channel[start + length - 1 - frame] *= gain;
    }
}
function normalize(channels) {
    let peak = 0;
    channels.forEach((channel) => {
        for (let index = 0; index < channel.length; index += 1) {
            peak = Math.max(peak, Math.abs(channel[index]));
        }
    });
    if (peak <= 0.98 || peak === 0)
        return;
    const gain = 0.98 / peak;
    channels.forEach((channel) => {
        for (let index = 0; index < channel.length; index += 1) {
            channel[index] *= gain;
        }
    });
}
function modulo(value, divisor) {
    return ((value % divisor) + divisor) % divisor;
}
function moduloFloat(value, divisor) {
    return ((value % divisor) + divisor) % divisor;
}
function clampUnit(value) {
    return Math.max(0, Math.min(1, value));
}
function retimeAudio(audio, enabled, sourceTempo, targetTempo) {
    if (!enabled ||
        !sourceTempo ||
        !Number.isFinite(sourceTempo) ||
        !Number.isFinite(targetTempo) ||
        targetTempo <= 0 ||
        Math.abs(sourceTempo - targetTempo) < 0.01) {
        return audio;
    }
    return timeStretchAudio(audio, Math.round(audio.length * (sourceTempo / targetTempo)));
}
function timeStretchAudio(audio, requestedLength) {
    const targetLength = Math.max(1, Math.round(requestedLength));
    if (targetLength === audio.length || audio.length < 64) {
        return targetLength === audio.length
            ? audio
            : resizeWithoutResampling(audio, targetLength);
    }
    const stretchFactor = targetLength / audio.length;
    const grainSize = chooseStretchWindow(audio.sampleRate, audio.length);
    const overlap = Math.max(1, Math.floor(grainSize / 2));
    const synthesisHop = Math.max(1, grainSize - overlap);
    const searchRadius = Math.max(16, Math.floor(grainSize / 4));
    const output = audio.channels.map(() => new Float32Array(targetLength));
    const firstGrainLength = Math.min(grainSize, audio.length, targetLength);
    for (let channel = 0; channel < output.length; channel += 1) {
        output[channel].set(audio.channels[channel].subarray(0, firstGrainLength), 0);
    }
    for (let synthesisStart = synthesisHop; synthesisStart < targetLength; synthesisStart += synthesisHop) {
        const expectedInputStart = Math.round(synthesisStart / stretchFactor);
        const inputStart = findBestGrainStart(output[0], audio.channels[0], synthesisStart, expectedInputStart, overlap, grainSize, searchRadius);
        const available = Math.min(grainSize, audio.length - inputStart, targetLength - synthesisStart);
        const crossfadeLength = Math.min(overlap, available);
        for (let channel = 0; channel < output.length; channel += 1) {
            const destination = output[channel];
            const source = audio.channels[channel];
            for (let frame = 0; frame < available; frame += 1) {
                const incoming = source[inputStart + frame] ?? 0;
                const outputFrame = synthesisStart + frame;
                if (frame < crossfadeLength) {
                    const mix = (frame + 1) / (crossfadeLength + 1);
                    destination[outputFrame] =
                        destination[outputFrame] * (1 - mix) + incoming * mix;
                }
                else {
                    destination[outputFrame] = incoming;
                }
            }
        }
    }
    applyEdgeFadeToChannels(output, audio.sampleRate);
    return {
        channels: output,
        sampleRate: audio.sampleRate,
        length: targetLength,
    };
}
function findBestGrainStart(rendered, source, outputStart, expectedStart, overlap, grainSize, searchRadius) {
    const maximumStart = Math.max(0, source.length - grainSize);
    const centre = Math.max(0, Math.min(maximumStart, expectedStart));
    const searchStart = Math.max(0, centre - searchRadius);
    const searchEnd = Math.min(maximumStart, centre + searchRadius);
    const comparisonLength = Math.min(overlap, rendered.length - outputStart, source.length);
    const candidateStep = comparisonLength > 512 ? 4 : 2;
    const sampleStep = comparisonLength > 512 ? 8 : 4;
    let bestStart = centre;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (let candidate = searchStart; candidate <= searchEnd; candidate += candidateStep) {
        let correlation = 0;
        let sourceEnergy = 0;
        let renderedEnergy = 0;
        for (let frame = 0; frame < comparisonLength; frame += sampleStep) {
            const existing = rendered[outputStart + frame] ?? 0;
            const incoming = source[candidate + frame] ?? 0;
            correlation += existing * incoming;
            sourceEnergy += incoming * incoming;
            renderedEnergy += existing * existing;
        }
        const denominator = Math.sqrt(sourceEnergy * renderedEnergy);
        const score = denominator > 1e-9 ? correlation / denominator : 0;
        if (score > bestScore) {
            bestScore = score;
            bestStart = candidate;
        }
    }
    return bestStart;
}
function chooseStretchWindow(sampleRate, inputLength) {
    const desired = Math.max(256, Math.floor(sampleRate * 0.032));
    let windowSize = 256;
    while (windowSize < desired && windowSize < 4096)
        windowSize *= 2;
    return Math.max(64, Math.min(windowSize, inputLength));
}
function resizeWithoutResampling(audio, targetLength) {
    const channels = audio.channels.map((input) => {
        const output = new Float32Array(targetLength);
        output.set(input.subarray(0, Math.min(input.length, targetLength)));
        return output;
    });
    return { ...audio, channels, length: targetLength };
}
function applyEdgeFadeToChannels(channels, sampleRate) {
    for (const channel of channels) {
        applyEdgeFade(channel, 0, channel.length, sampleRate);
    }
}
function applyOfflineFilter(audio, settings) {
    if (!settings.enabled)
        return audio;
    const channels = audio.channels.map((input) => {
        let output = runBiquad(input, audio.sampleRate, settings);
        if (settings.poles === 4) {
            output = runBiquad(output, audio.sampleRate, settings);
        }
        return output;
    });
    return { ...audio, channels };
}
function runBiquad(input, sampleRate, settings) {
    const cutoff = Math.min(Math.max(settings.cutoff, 20), sampleRate * 0.45);
    const q = Math.max(0.2, Math.min(settings.resonance, 20));
    const omega = (2 * Math.PI * cutoff) / sampleRate;
    const cosine = Math.cos(omega);
    const sine = Math.sin(omega);
    const alpha = sine / (2 * q);
    let b0 = 1;
    let b1 = 0;
    let b2 = 0;
    let a0 = 1;
    let a1 = -2 * cosine;
    let a2 = 1 - alpha;
    if (settings.mode === "lowpass") {
        b0 = (1 - cosine) / 2;
        b1 = 1 - cosine;
        b2 = (1 - cosine) / 2;
        a0 = 1 + alpha;
    }
    else if (settings.mode === "highpass") {
        b0 = (1 + cosine) / 2;
        b1 = -(1 + cosine);
        b2 = (1 + cosine) / 2;
        a0 = 1 + alpha;
    }
    else {
        b0 = alpha;
        b1 = 0;
        b2 = -alpha;
        a0 = 1 + alpha;
    }
    b0 /= a0;
    b1 /= a0;
    b2 /= a0;
    a1 /= a0;
    a2 /= a0;
    const output = new Float32Array(input.length);
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let index = 0; index < input.length; index += 1) {
        const x = input[index];
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        output[index] = y;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
    }
    return output;
}
function encodeWav(audio) {
    const channelCount = Math.min(2, audio.channels.length);
    const bytesPerSample = 2;
    const blockAlign = channelCount * bytesPerSample;
    const dataSize = audio.length * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);
    writeText(view, 0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeText(view, 8, "WAVE");
    writeText(view, 12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channelCount, true);
    view.setUint32(24, audio.sampleRate, true);
    view.setUint32(28, audio.sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeText(view, 36, "data");
    view.setUint32(40, dataSize, true);
    let offset = 44;
    for (let frame = 0; frame < audio.length; frame += 1) {
        for (let channel = 0; channel < channelCount; channel += 1) {
            const sample = Math.max(-1, Math.min(1, audio.channels[channel][frame] ?? 0));
            view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
            offset += bytesPerSample;
        }
    }
    return new Blob([buffer], { type: "audio/wav" });
}
async function createZip(entries) {
    const localParts = [];
    const centralParts = [];
    let localOffset = 0;
    for (const entry of entries) {
        const nameBytes = new TextEncoder().encode(entry.name);
        const data = new Uint8Array(await entry.blob.arrayBuffer());
        const checksum = crc32(data);
        const localHeader = new ArrayBuffer(30);
        const localView = new DataView(localHeader);
        localView.setUint32(0, 0x04034b50, true);
        localView.setUint16(4, 20, true);
        localView.setUint16(6, 0, true);
        localView.setUint16(8, 0, true);
        localView.setUint16(10, 0, true);
        localView.setUint16(12, 0, true);
        localView.setUint32(14, checksum, true);
        localView.setUint32(18, data.length, true);
        localView.setUint32(22, data.length, true);
        localView.setUint16(26, nameBytes.length, true);
        localView.setUint16(28, 0, true);
        localParts.push(localHeader, nameBytes, data);
        const centralHeader = new ArrayBuffer(46);
        const centralView = new DataView(centralHeader);
        centralView.setUint32(0, 0x02014b50, true);
        centralView.setUint16(4, 20, true);
        centralView.setUint16(6, 20, true);
        centralView.setUint16(8, 0, true);
        centralView.setUint16(10, 0, true);
        centralView.setUint16(12, 0, true);
        centralView.setUint16(14, 0, true);
        centralView.setUint32(16, checksum, true);
        centralView.setUint32(20, data.length, true);
        centralView.setUint32(24, data.length, true);
        centralView.setUint16(28, nameBytes.length, true);
        centralView.setUint16(30, 0, true);
        centralView.setUint16(32, 0, true);
        centralView.setUint16(34, 0, true);
        centralView.setUint16(36, 0, true);
        centralView.setUint32(38, 0, true);
        centralView.setUint32(42, localOffset, true);
        centralParts.push(centralHeader, nameBytes);
        localOffset += 30 + nameBytes.length + data.length;
    }
    const centralDirectory = new Blob(centralParts);
    const end = new ArrayBuffer(22);
    const endView = new DataView(end);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(4, 0, true);
    endView.setUint16(6, 0, true);
    endView.setUint16(8, entries.length, true);
    endView.setUint16(10, entries.length, true);
    endView.setUint32(12, centralDirectory.size, true);
    endView.setUint32(16, localOffset, true);
    endView.setUint16(20, 0, true);
    return new Blob([...localParts, centralDirectory, end], {
        type: "application/zip",
    });
}
function writeText(view, offset, text) {
    for (let index = 0; index < text.length; index += 1) {
        view.setUint8(offset + index, text.charCodeAt(index));
    }
}
const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let value = 0; value < 256; value += 1) {
        let current = value;
        for (let bit = 0; bit < 8; bit += 1) {
            current = (current & 1) !== 0
                ? 0xedb88320 ^ (current >>> 1)
                : current >>> 1;
        }
        table[value] = current >>> 0;
    }
    return table;
})();
function crc32(data) {
    let crc = 0xffffffff;
    for (const byte of data) {
        crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}
/**
 * Where `makeSlices` cuts a source, in frames, first and last edge included: what the LUNA
 * Add On draws as slice lines. (Added for BreakChopper for LUNA; not in the web app.)
 */
function sliceStarts(source, requestedCount, model) {
    const count = Math.max(4, Math.min(requestedCount, source.length));
    return model === "Transient"
        ? transientStarts(source.channels[0], count)
        : gridStarts(source.length, count);
}

globalThis.BreakChopperEngine = { seedFromText, audioBufferToData, audioDataToBuffer, waveformPeaks, planVariation, renderPlan, sliceCount, generateVariation, retimeAudio, timeStretchAudio, applyOfflineFilter, encodeWav, createZip, sliceStarts };
})();
