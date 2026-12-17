import { createEngine, processBlock, mergePreset } from './engine.js';
// Offsets describe the automatic chord. Played notes always replace it.
export const patches = [
  ['Classic', 45, [0], 12, 5, 0, 0.03, 0.02],
  ['Subway', 36, [0, 12], 6, 4, -3, 0.12, 0.04],
  ['Valve guitar', 52, [0], 4, 6, 2, 0.08, 0.07],
  ['Glass choir', 43, [0, 7, 12, 16], 10, 5, 1, 0.42, 0.18],
  ['Velvet 9', 41, [0, 7, 14, 15], 9, 4, 0, 0.24, 0.08],
  ['Laser', 57, [0], 3, 7, 3, 0.12, 0.12],
  ['Radio', 48, [0, 12], 18, 8, -1, 0.02, 0],
  ['Octave funk', 40, [0, 12, 19], 7, 5, 0, 0.18, 0.04],
];
export class Voice {
  constructor(rate) {
    this.rate = rate;
    this.e = createEngine(rate, {}, { skipVoice: true });
    this.e.source = 'mic';
    this.osc = new Map();
    this.hp = this.cab = this.open = this.env = this.frame = 0;
    this.air = 0;
    this.bendNow = 1;
    this.lfo = 0;
    this.e.vowel = new Float32Array(32);
    this.configure({});
  }
  configure({
    style = 0,
    root = 45,
    mix = 0.12,
    notes = [],
    gate = false,
    external = false,
    bend = 0,
    vibrato = 0,
    glide = 0,
    shift = 0,
    freeze = false,
  }) {
    const [, , intervals, , q, formant, chorus, reverb] = patches[style];
    this.style = style;
    this.mix = mix;
    this.external = external;
    this.bend = 2 ** (bend / 12);
    this.vibrato = vibrato;
    this.glide = glide;
    if (!freeze) this.e.frozen = false;
    this.freeze = freeze;
    if (this.last !== style || this.shift !== shift) {
      this.shift = shift;
      this.e.preset = mergePreset({
        bands: 32,
        mode: style === 2 ? 'talkbox' : 'robot',
        q,
        formant: formant + shift,
        attack: 0.003,
        release: style === 6 ? 0.026 : 0.048,
        noiseBlend: 0,
        sibilance: 0,
        dryWet: 1,
        gain: 1.15,
        chorus,
        reverb,
        delayMix: 0,
      });
      this.last = style;
    }
    const chord = notes.length || gate ? notes : intervals.map((i) => [root + i, 0.86]);
    this.active = external || chord.length > 0;
    for (const o of this.osc.values()) o.target = 0;
    const solo = glide > 0 && notes.length > 0;
    for (const [n, v] of solo ? notes.slice(-1) : chord.slice(0, 8)) {
      const id = solo ? 'lead' : n;
      const freq = 440 * 2 ** ((n - 69) / 12);
      if (!this.osc.has(id)) this.osc.set(id, { p: 0, b: 0, hz: freq, vol: 0 });
      const osc = this.osc.get(id);
      osc.to = freq;
      osc.target = solo ? v : v / Math.sqrt(chord.length);
    }
  }
  run(input, out, ext) {
    const rate = this.rate,
      guitar = this.style === 2;
    if (this.bus?.length !== out.length) this.bus = new Float32Array(out.length);
    const bus = this.bus;
    bus.fill(0);
    if (this.mod?.length !== bus.length) this.mod = new Float32Array(bus.length);
    const slew = this.glide ? 1 - Math.exp(-3 / ((rate * this.glide) / 1000)) : 1;
    for (let j = 0; j < bus.length; j++) {
      this.lfo = (this.lfo + 5.6 / rate) % 1;
      this.bendNow += (this.bend - this.bendNow) * 0.014;
      this.mod[j] = this.bendNow * (1 + Math.sin(2 * Math.PI * this.lfo) * this.vibrato * 0.00057762);
    }
    if (this.external) {
      if (ext) for (let j = 0; j < bus.length; j++) bus[j] = ext[j] * 1.8;
    } else
      for (const [n, o] of this.osc) {
        for (let j = 0; j < bus.length; j++) {
          o.hz += (o.to - o.hz) * slew;
          const step = (o.hz * this.mod[j]) / rate;
          o.vol += (o.target - o.vol) * 0.009;
          o.p = (o.p + step) % 1;
          o.b = (o.b + step * 1.005) % 1;
          const p = o.p;
          // Smooth the saw discontinuity across one sample on either side.
          const edge = p < step ? (1 - p / step) ** 2 : p > 1 - step ? -1 * ((p - 1) / step + 1) ** 2 : 0;
          const saw = 2 * p - 1 + edge;
          const tri = 1 - 4 * Math.abs(p - 0.5);
          let y = saw;
          if (guitar) y = tri + 0.36 * Math.sin(12.566 * p) + 0.2 * saw;
          if (this.style === 3 || this.style === 4) y = 0.7 * saw + 0.58 * (1 - 4 * Math.abs(o.b - 0.5));
          if (this.style === 5 || this.style === 7) y = Math.tanh(2 * tri) * 0.61 + 0.89 * saw;
          if (this.style === 1) y = 0.7 * tri + 0.55 * saw;
          bus[j] += o.vol * y;
        }
        if (!o.target && o.vol < 0.0001) this.osc.delete(n);
      }
    for (let j = 0; j < bus.length; j++) {
      if (guitar) {
        const drive = Math.tanh(4.4 * bus[j] + 0.22) - 0.2165;
        this.cab += 0.43 * (drive - this.cab);
        bus[j] = this.cab;
      } else bus[j] = Math.tanh(1.6 * bus[j]);
    }
    // The original synth smooths its oscillator heavily. An external bus already
    // has envelopes, so preserve upper formants and leave headroom for chords.
    for (let i = 0; i < bus.length; i++) bus[i] *= 0.095;
    const e = this.e;
    if (this.freeze && !e.frozen && e.vowel.some((v) => v > 0.005)) e.frozen = true;
    processBlock(e, input, out, bus);
    if (!e.frozen) {
      for (let k = 0; k < 32; k++) e.vowel[k] = e.bands[k].env;
    }
    for (let j = 0; j < out.length; j++) {
      const x = this.e.frozen ? 0 : input[j];
      this.hp += 0.42 * (x - this.hp);
      this.open += ((this.active ? 1 : 0) - this.open) * 0.008;
      const consonant = (x - this.hp) * (guitar ? 0.12 : 0.29);
      out[j] = 0.9 * this.open * Math.tanh((out[j] * 1.35 + consonant) * (1 - this.mix) + x * this.mix);
    }
  }
}
// A sequence records changes in key and expression state at clip-relative times.
export function renderPerformance(input, rate, events, patch, seconds) {
  const voice = new Voice(rate);
  const sorted = events.slice().sort((a, b) => a.time - b.time);
  const output = new Float32Array(Math.ceil(seconds * rate));
  let index = 0,
    state = { notes: [] };
  for (let i = 0; i < output.length; i += 128) {
    if (i === 0 || sorted[index]?.time <= i / rate) {
      while (index < sorted.length && sorted[index].time <= i / rate) state = sorted[index++];
      voice.configure({ ...patch, ...state, gate: true, external: false });
    }
    const y = output.subarray(i, i + 128);
    const x = new Float32Array(y.length);
    for (let j = 0; j < y.length; j++) x[j] = input[(i + j) % input.length];
    voice.run(x, y);
  }
  return output;
}
