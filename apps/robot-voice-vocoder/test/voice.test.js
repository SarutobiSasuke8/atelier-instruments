import test from 'node:test';
import assert from 'node:assert/strict';
import { Voice, patches } from '../voice.js';
import { makeDemoVowel } from '../engine.js';
const sr = 44100;
const x = makeDemoVowel(sr, 0.35);
function render(config, signal = x, external) {
  const voice = new Voice(sr);
  voice.configure(config);
  const y = new Float32Array(signal.length);
  for (let i = 0; i < signal.length; i += 128)
    voice.run(signal.subarray(i, i + 128), y.subarray(i, i + 128), external?.subarray(i, i + 128));
  assert.ok(y.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.901));
  return y;
}
test('all voices speak without keys, no output from silence', () => {
  patches.forEach(([, root], style) => {
    assert.ok(render({ style, root }).some((v) => Math.abs(v) > 0.02));
    assert.ok(render({ style }, new Float32Array(4096)).every((v) => v === 0));
  });
});
test('keys gate and change pitch', () => {
  assert.ok(render({ gate: true }).every((v) => !v));
  const strength = (y, n) =>
    Math.hypot(
      ...[Math.cos, Math.sin].map((fn) => y.reduce((r, v, j) => r + v * fn((j * 2 * Math.PI * n) / sr), 0)),
    );
  for (const [note, f] of [
    [45, 110],
    [52, 164.81],
  ]) {
    const y = render({ gate: true, notes: [[note, 1]] });
    assert.ok(strength(y, f) > strength(y, f + 17));
  }
});
test('external tone drives the filter bank independently of internal pitch', () => {
  const carrier = x.map((_, j) => Math.sin((2 * Math.PI * j * 250) / sr));
  const a = render({ external: true, root: 48 }, x, carrier);
  assert.deepEqual(a, render({ external: true, root: 56 }, x, carrier));
  assert.notDeepEqual(a, render({ external: true }, x, new Float32Array(x.length)));
});
