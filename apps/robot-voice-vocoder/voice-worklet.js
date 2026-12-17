import { Voice } from './voice.js';
class VoiceBox extends AudioWorkletProcessor {
  constructor() {
    super();
    this.voice = new Voice(sampleRate);
    this.port.onmessage = ({ data: m }) => {
      if (m.config) this.voice.configure(m.config);
      if (m.clip) this.clip = m.clip;
      if (m.carrier !== undefined) this.carrier = m.carrier;
      if (m.loop !== undefined) this.loop = m.loop;
      if (m.dry !== undefined) this.dry = m.dry;
      if (m.seek !== undefined) {
        this.flush();
        this.pos = m.seek;
      }
      if (m.stop || m.start) {
        this.flush();
        this.mode = m.start;
        this.id = m.id;
        this.pos = m.pos || 0;
        this.peak = 0;
        this.voice = new Voice(sampleRate);
        if (m.config) this.voice.configure(m.config);
      }
    };
    this.buf = new Float32Array(2048);
    this.count = 0;
    this.gain = 1;
  }
  flush() {
    if (!this.count) return;
    const block = this.buf.slice(0, this.count);
    this.port.postMessage({ id: this.id, pos: this.pos, block, peak: this.peak }, [block.buffer]);
    this.count = 0;
    this.peak = 0;
  }
  process(ins, outs) {
    if (!this.mode) return true;
    const y = outs[0][0],
      mic = ins[0][0],
      line = ins[1][0],
      live = this.mode === 'live';
    if (this.x?.length !== y.length) {
      this.x = new Float32Array(y.length);
      this.z = new Float32Array(y.length);
    }
    const n = live ? y.length : Math.min(y.length, this.clip.length - this.pos);
    for (let i = 0; i < y.length; i++) {
      const index = this.pos + i;
      let v = live ? mic?.[i] || 0 : this.clip[index] || 0;
      if (live) {
        this.gain +=
          (Math.min(5, 0.48 / Math.max(0.01, Math.abs(v))) - this.gain) *
          (0.48 < Math.abs(v) * this.gain ? 0.025 : 0.00012);
        v = Math.tanh(v * this.gain);
      }
      this.peak = Math.max(this.peak, Math.abs(v));
      this.x[i] = v;
      this.z[i] = this.carrier?.length ? this.carrier[index % this.carrier.length] : line?.[i] || 0;
    }
    this.voice.run(this.x, y, this.z);
    if (this.dry) y.set(this.x);
    for (let i = 0; i < n; i++) this.buf[this.count++] = y[i];
    this.pos += n;
    if (this.count + 128 > this.buf.length) this.flush();
    if (!live && this.pos >= this.clip.length) {
      y.fill(0, n);
      this.flush();
      if (this.loop || this.voice.e.frozen) this.pos = 0;
      else {
        this.mode = null;
        this.port.postMessage({ id: this.id, end: true });
      }
    }
    return true;
  }
}
registerProcessor('atelier-voice', VoiceBox);
