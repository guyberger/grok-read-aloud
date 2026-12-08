(function (ns) {
  "use strict";

  /**
   * Browser half of speed.
   *
   * The stretch itself is the shared reading engine. This file decodes the
   * mp3 with Web Audio, caches that, and hands the samples to the engine.
   * Both players then play the result at 1×, which is what keeps the pitch
   * where it was recorded.
   */
  const speed = globalThis.__readAloudEngine && globalThis.__readAloudEngine.stretch;
  if (!speed) throw new Error("Reading engine is not loaded.");
  const { SPEECH_SAMPLE_RATE, isUnity, stretchSync, stretch, encodeWav } = speed;

  /** Decoded audio, by the bytes it came from — shared by both engines. */
  const decoded = new WeakMap();
  /** Stretched audio, by those same bytes and then by rate. Two rates each. */
  const stretched = new WeakMap();

  /** Mono samples at the speech rate, decoded once per set of bytes. */
  function decode(bytes) {
    let pending = decoded.get(bytes);
    if (!pending) {
      pending = (async () => {
        const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
        const context = new Offline(1, 1, SPEECH_SAMPLE_RATE);
        const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        const buffer = await context.decodeAudioData(copy);
        let samples = buffer.getChannelData(0);
        if (buffer.numberOfChannels > 1) {
          samples = Float32Array.from(samples);
          for (let channel = 1; channel < buffer.numberOfChannels; channel += 1) {
            const data = buffer.getChannelData(channel);
            for (let i = 0; i < samples.length; i += 1) samples[i] += data[i];
          }
          for (let i = 0; i < samples.length; i += 1) samples[i] /= buffer.numberOfChannels;
        }
        return { samples, sampleRate: buffer.sampleRate, duration: samples.length / buffer.sampleRate };
      })();
      decoded.set(bytes, pending);
      pending.catch(() => decoded.delete(bytes));
    }
    return pending;
  }

  /**
   * The audio in `bytes` at `rate`, pitch untouched: `{ samples, sampleRate,
   * rate }`, or null if it was cancelled first. Rendered once per rate.
   */
  async function render(bytes, rate, { isCancelled } = {}) {
    const audio = await decode(bytes);
    if (isUnity(rate)) return { samples: audio.samples, sampleRate: audio.sampleRate, rate: 1 };
    const byRate = stretched.get(bytes) ?? new Map();
    stretched.set(bytes, byRate);
    const key = rate.toFixed(3);
    let samples = byRate.get(key);
    if (!samples) {
      if (isCancelled?.()) return null;
      samples = await stretch(audio.samples, rate, audio.sampleRate, { isCancelled });
      if (!samples) return null;
      byRate.delete(key);
      byRate.set(key, samples);
      while (byRate.size > 2) byRate.delete(byRate.keys().next().value);
    }
    return { samples, sampleRate: audio.sampleRate, rate };
  }

  ns.stretch = { SPEECH_SAMPLE_RATE, isUnity, stretchSync, stretch, encodeWav, decode, render };
})(globalThis.__readAloud || (globalThis.__readAloud = {}));
