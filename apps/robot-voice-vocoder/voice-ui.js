import { Voice, patches, renderPerformance } from './voice.js';
import { makeDemoVowel } from './engine.js';
import { downloadWav } from '../../shared/wav-export.js';
const $ = (id) => document.getElementById(id),
  say = (s) => ($('msg').textContent = s);
let ctx,
  node,
  ready,
  clip,
  pos = 0,
  mode = '',
  job = 0,
  loop = false,
  dry = false,
  style = 0,
  gate = false;
let mic,
  line,
  carrier,
  recorder,
  backup,
  recording = false,
  blocks = [],
  frames = 0,
  output;
const pressed = (id, b) => $(id).setAttribute('aria-pressed', String(b));
const post = (data) => node?.port.postMessage(data);
const clock = (t) => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const g = $('wave').getContext('2d'),
  bars = new Float32Array(290);
let base = 48,
  hold = false,
  latch = [];
const fingers = new Map(),
  kb = $('kb'),
  keyCodes = 'ZSXDCVGBHNJM,L.;/';
const letters = [
  'Z',
  'S',
  'X',
  'D',
  'C',
  'V',
  'G',
  'B',
  'H',
  'N',
  'J',
  'M',
  'Q',
  '2',
  'W',
  '3',
  'E',
  'R',
  '5',
  'T',
  '6',
  'Y',
  '7',
  'U',
  'I',
];
const nameOf = (n) => 'C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ')[n % 12] + (Math.floor(n / 12) - 1);
let freeze = false,
  legato = false,
  seqStart = null,
  events = [],
  duration = 0,
  preview = null,
  oldLoop = false;
function expression() {
  const glide = +$('glide').value,
    bend = +$('bend').value,
    vibrato = +$('vib').value,
    shift = +$('shift').value;
  for (const [id, value] of Object.entries({
    glide: glide + ' ms',
    bend: bend + ' st',
    vib: vibrato + ' ct',
    shift: shift + ' st',
  }))
    $(id + 'Val').textContent = value;
  return { freeze, glide: legato ? Math.max(1, glide) : 0, bend, vibrato, shift };
}
function logKeys(c) {
  if (seqStart === null) return;
  const time = ctx.currentTime - seqStart;
  const { notes, freeze, bend, vibrato, shift, glide, style, mix } = c;
  const next = { notes, freeze, bend, vibrato, shift, glide, style, mix };
  if (JSON.stringify(next) === JSON.stringify(events.at(-1)?.data)) return;
  events.push({ time, data: next });
  $('eventCount').textContent = events.length + ' events';
}
function sequenceStop() {
  if (seqStart === null) return;
  duration = ctx.currentTime - seqStart + 0.12;
  seqStart = null;
  events.push({ time: duration - 0.12, data: { notes: [] } });
  loop = oldLoop;
  post({ loop });
  $('arm').textContent = 'Record keys';
  pressed('arm', false);
  edit();
}
function edit() {
  const rows = $('rows');
  rows.replaceChildren();
  $('eventCount').textContent = events.length + ' events';
  for (const [i, event] of events.entries()) {
    const row = rows.insertRow(),
      d = event.data;
    function field(type, value, onchange) {
      const el = document.createElement('input');
      el.type = type;
      if (type === 'checkbox') el.checked = value;
      else el.value = value;
      if (type === 'number') el.step = 'any';
      el.onchange = () => {
        try {
          onchange(el);
          el.setCustomValidity('');
        } catch {
          say('Invalid edit. Use MIDI notes from 0 to 127.');
          edit();
        }
      };
      row.insertCell().append(el);
    }
    field('number', event.time.toFixed(3), (el) => {
      event.time = limit(el.value, 0, 300);
    });
    field('text', d.notes.map((n) => n[0]).join(' '), (el) => {
      d.notes = el.value.trim()
        ? el.value
            .trim()
            .split(/[ ,]+/)
            .slice(0, 8)
            .map((n) => [Math.round(limit(n, 0, 127)), 0.93])
        : [];
    });
    for (const key of ['bend', 'vibrato'])
      field('number', d[key] || 0, (el) => {
        d[key] = limit(el.value, key === 'bend' ? -2 : 0, key === 'bend' ? 2 : 80);
      });
    field('checkbox', d.freeze, (el) => {
      d.freeze = el.checked;
    });
    const del = document.createElement('button');
    del.textContent = '×';
    del.onclick = () => {
      events.splice(i, 1);
      edit();
    };
    row.insertCell().append(del);
  }
}
function limit(n, min, max) {
  n = Number(n);
  if (!Number.isFinite(n) || n < min || n > max) throw Error('Value outside range');
  return n;
}
function stopPreview() {
  if (preview) {
    preview.onended = null;
    preview.stop();
    preview = null;
    $('replay').textContent = 'Replay';
  }
}

function config() {
  return {
    style,
    ...expression(),
    root: +$('pitch').value,
    mix: +$('clear').value / 100,
    gate,
    notes: [...new Map(hold ? latch : [...fingers.values()])].slice(-8),
    external: !!(line || carrier),
  };
}
function sync() {
  const c = config();
  $('status').textContent = c.external
    ? 'External pitch'
    : c.notes.length
      ? 'Keys · ' + c.notes.map(([n]) => nameOf(n)).join(' ')
      : gate
        ? 'Keys · Hold a note'
        : 'Auto · Play keys to override';
  for (const key of kb.children)
    key.classList.toggle(
      'on',
      c.notes.some(([n]) => n === +key.dataset.n),
    );
  post({ config: c });
  logKeys(c);
  $('note').textContent = nameOf(c.root);
  $('mix').textContent = Math.round(100 * c.mix) + '%';
  for (const el of [$('pitch'), $('clear')])
    el.parentElement.style.setProperty(
      '--angle',
      -135 + (270 * (el.value - el.min)) / (el.max - el.min) + 'deg',
    );
}
function controls() {
  const live = mode === 'live';
  pressed('live', live);
  pressed('ab', dry);
  pressed('loop', loop);
  pressed('capture', recording);
  $('live').textContent = live ? '■ Stop mic' : '◉ Live mic';
  $('rec').textContent = recorder ? '■ Stop' : '● Record voice';
  $('rec').disabled = live;
  for (const id of ['test', 'open', 'live']) $(id).disabled = !!recorder;
  for (const id of ['play', 'ab', 'loop', 'seek']) $(id).disabled = !clip || live || !!recorder;
  $('save').disabled = !clip || !!line || live || !!recorder;
  $('backup').hidden = !backup;
  $('play').textContent = mode === 'file' ? 'Ⅱ Pause' : '▶ Play';
  $('capture').disabled = !mode && !recording;
  $('capture').textContent = recording ? '■ Finish take' : '● Capture output';
  $('take').disabled = !output || recording;
  $('ab').textContent = dry ? 'Robot' : 'Original';
  $('gate').textContent = gate ? 'Keys' : 'Auto';
  pressed('gate', gate);
  for (const id of ['gate', 'hold', 'pitch']) $(id).disabled = !!(carrier || line);
  sync();
}
function finish() {
  if (!recording) return;
  recording = false;
  if (frames) {
    output = new Float32Array(frames);
    let offset = 0;
    for (const block of blocks) {
      output.set(block, offset);
      offset += block.length;
    }
    say('Take ready. Save output to keep the performance.');
  }
  blocks = [];
  frames = 0;
  controls();
}
async function init() {
  if (!window.isSecureContext || !window.AudioWorkletNode)
    throw Error('Use HTTPS or localhost in a modern browser.');
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  await ctx.resume();
  ready ??= ctx.audioWorklet.addModule(new URL('./voice-worklet.js', import.meta.url)).then(() => {
    node = new AudioWorkletNode(ctx, 'atelier-voice', {
      numberOfInputs: 2,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    node.connect(ctx.destination);
    node.onprocessorerror = () => {
      stop();
      say('Audio engine stopped. Reload this page.');
    };
    node.port.onmessage = ({ data }) => {
      if (data.id !== job) return;
      if (data.end) {
        mode = '';
        pos = 0;
        finish();
        controls();
        return;
      }
      if (seqStart !== null && ctx.currentTime - seqStart > 299) {
        stop();
        return;
      }
      pos = data.pos;
      if (mode === 'live') {
        bars.copyWithin(0, 1);
        bars[289] = data.peak;
      }
      if (recording) {
        blocks.push(data.block);
        frames += data.block.length;
        if (frames >= ctx.sampleRate * 300) finish();
      }
    };
  });
  await ready;
}
function close(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}
function stop() {
  stopPreview();
  sequenceStop();
  post({ stop: true });
  job++;
  finish();
  close(mic);
  mic = null;
  if (mode === 'live') {
    pos = 0;
    waveform();
  }
  mode = '';
  controls();
}
function play(kind = 'file') {
  stopPreview();
  mode = kind;
  if (kind === 'live' || pos >= clip.length) pos = 0;
  post({ start: mode, config: config(), id: ++job, pos, dry, loop });
  controls();
}
function waveform() {
  bars.fill(0);
  if (clip)
    for (let i = 0; i < clip.length; i++) {
      const k = Math.floor((i * bars.length) / clip.length);
      bars[k] = Math.max(bars[k], Math.abs(clip[i]));
    }
}
function draw() {
  const t = pos / (ctx?.sampleRate || 44100),
    d = (clip?.length || 0) / (ctx?.sampleRate || 44100);
  $('time').textContent = mode === 'live' ? 'MIC ' + clock(t) : clock(t) + ' / ' + clock(d);
  $('seek').value = d ? t / d : 0;
  g.clearRect(0, 0, 1450, 200);
  if (!d && !mode) {
    g.beginPath();
    g.lineWidth = 3;
    g.strokeStyle = '#94ffd2';
    for (let j = 0; j < 1450; j++) {
      const a = j / 1450;
      g.lineTo(
        j,
        100 +
          Math.sin(112 * a) *
            Math.pow(Math.sin(Math.PI * a), 2) *
            (42 + 33 * Math.cos(21 * a) + 9 * Math.sin(53 * a)),
      );
    }
    g.stroke();
  } else
    bars.forEach((v, i) => {
      g.fillStyle = mode !== 'live' && i < (290 * t) / d ? '#ffb482' : '#98efce';
      g.fillRect(i * 5, 98 - v * 95, 3, 4 + 190 * v);
    });
}
setInterval(draw, 55);
function useClip(x, label) {
  stop();
  clip = x;
  pos = 0;
  dry = false;
  $('name').textContent = label;
  post({ clip });
  waveform();
  play();
  say(gate ? 'Hold keys to hear your vocal.' : 'Play a chord or let the automatic pitch run.');
}
async function decode(file, voice = true) {
  const audio = await ctx.decodeAudioData(await file.arrayBuffer());
  const x = new Float32Array(audio.length);
  let best = 0,
    loudest;
  for (let i = 0; i < audio.numberOfChannels; i++) {
    const channel = audio.getChannelData(i);
    let energy = 0;
    for (let j = 0; j < x.length; j++) {
      x[j] += channel[j] / audio.numberOfChannels;
      energy += channel[j] ** 2;
    }
    if (energy > best) {
      best = energy;
      loudest = channel;
    }
  }
  if (x.reduce((s, v) => s + v * v, 0) < best * 0.12) x.set(loudest);
  let peak = 0,
    cross = 0,
    dc = 0;
  for (let j = 0; j < x.length; j++) {
    dc += 0.004 * (x[j] - dc);
    x[j] -= dc;
    if (x[j] * x[j - 1] < 0) cross++;
    peak = Math.max(peak, Math.abs(x[j]));
  }
  if (!Number.isFinite(peak) || peak < 0.00005) throw Error('Silent clip. Check your input.');
  if (voice && cross / x.length > 0.32) throw Error('This looks like noise. Load the original speech.');
  for (let j = 0; j < x.length; j++) x[j] *= 0.82 / peak;
  return x;
}
function safe(fn) {
  return async (e) => {
    try {
      await fn(e);
    } catch (err) {
      say(err.message || 'Audio could not start.');
      controls();
    }
  };
}
const load = safe(async (file) => {
  if (!file || recorder) return;
  await init();
  useClip(await decode(file), file.name);
});
$('open').onclick = () => $('file').click();
$('file').onchange = (e) => {
  load(e.target.files[0]);
  e.target.value = '';
};
window.ondragover = (e) => {
  e.preventDefault();
  document.body.classList.add('drag');
};
window.ondragleave = () => document.body.classList.remove('drag');
window.ondrop = (e) => {
  e.preventDefault();
  window.ondragleave();
  load(e.dataTransfer.files[0]);
};
$('test').onclick = safe(async () => {
  await init();
  useClip(makeDemoVowel(ctx.sampleRate, 6), 'Vowel demo');
});
$('play').onclick = () => (mode ? stop() : play());
$('ab').onclick = () => {
  dry = !dry;
  post({ dry });
  if (!mode) play();
  controls();
};
$('loop').onclick = () => {
  loop = !loop;
  post({ loop });
  controls();
};
$('seek').oninput = (e) => {
  pos = Math.min(clip.length - 1, Math.floor(+e.target.value * clip.length));
  post({ seek: pos });
};
$('gate').onclick = () => {
  gate = !gate;
  reset();
  controls();
  say(gate ? 'Keys only. Release all keys for silence.' : 'Auto fills the gaps between notes.');
};
$('capture').onclick = () => {
  if (recording) return finish();
  recording = true;
  controls();
  say('Capturing what you hear · 5 min maximum.');
};
$('take').onclick = () => downloadWav(output, ctx.sampleRate, 'VoiceBox-performance.wav');
$('backup').onclick = () => downloadWav(backup, ctx.sampleRate, 'VoiceBox-clean.wav');
$('save').onclick = () => {
  const v = new Voice(ctx.sampleRate),
    c = config();
  if (c.gate && !c.notes.length && !carrier)
    return say('Hold a note or select Auto. Save output keeps your played notes.');
  v.configure(c);
  const y = new Float32Array(clip.length),
    z = new Float32Array(128);
  for (let i = 0; i < clip.length; i += 128) {
    if (carrier) for (let j = 0; j < 128; j++) z[j] = carrier[(i + j) % carrier.length];
    v.run(clip.subarray(i, i + 128), y.subarray(i, i + 128), z);
  }
  downloadWav(y, ctx.sampleRate, 'VoiceBox-' + patches[style][0] + '.wav');
  say('Full clip with current settings. Capture output records key changes.');
};
const getInput = (deviceId) =>
  navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: deviceId ? { exact: deviceId } : undefined,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
function connect(stream, index) {
  const source = ctx.createMediaStreamSource(stream);
  source.connect(node, 0, index);
  stream.getAudioTracks()[0].onended = () => {
    if (index === 0) stop();
    else internal();
  };
}
$('live').onclick = safe(async () => {
  if (mode === 'live') {
    stop();
    if (!output) say('Microphone off.');
    return;
  }
  await init();
  stop();
  say('Use headphones. Allow microphone access to start.');
  mic = await getInput();
  if (
    line &&
    line.getAudioTracks()[0].getSettings().deviceId === mic.getAudioTracks()[0].getSettings().deviceId
  ) {
    close(mic);
    mic = null;
    throw Error('Choose a different input for your carrier.');
  }
  connect(mic, 0);
  dry = false;
  bars.fill(0);
  play('live');
  say('Live mic · Headphones on. Sing or talk and play the keys.');
});
$('rec').onclick = safe(async () => {
  if (recorder) {
    recorder.stop();
    return;
  }
  await init();
  stop();
  const stream = await getInput(),
    chunks = [];
  try {
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (e) => chunks.push(e.data);
    recorder.onstop = safe(async () => {
      close(stream);
      const blob = new Blob(chunks, { type: recorder.mimeType });
      recorder = null;
      controls();
      backup = await decode(blob);
      useClip(backup, 'Microphone take');
    });
    recorder.start();
    controls();
    say('Recording clean voice. Press Stop to hear the result.');
  } catch (err) {
    close(stream);
    recorder = null;
    throw err;
  }
});
function internal() {
  close(line);
  line = null;
  carrier = null;
  post({ carrier: null });
  $('routing').textContent = 'Carrier · Built-in synth';
  controls();
}
$('internal').onclick = internal;
$('external').onclick = () => $('carrier').click();
$('carrier').onchange = safe(async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  await init();
  const x = await decode(file, false);
  internal();
  carrier = x;
  post({ carrier });
  $('routing').textContent = 'Carrier · ' + file.name;
  controls();
  say('External tone sets the pitch. Select Built-in synth to play keys.');
  if (clip && !mode) play();
});
$('devices').onclick = safe(async () => {
  const temp = await getInput();
  close(temp);
  $('device').replaceChildren();
  for (const dev of await navigator.mediaDevices.enumerateDevices()) {
    if (dev.kind === 'audioinput') $('device').add(new Option(dev.label || 'Audio input', dev.deviceId));
  }
  say('Select your instrument input. Use headphones.');
});
$('line').onclick = safe(async () => {
  const id = $('device').value;
  if (!id) throw Error('Find inputs first.');
  await init();
  const stream = await getInput(id);
  if (
    mic &&
    mic.getAudioTracks()[0].getSettings().deviceId === stream.getAudioTracks()[0].getSettings().deviceId
  ) {
    close(stream);
    throw Error('Choose a separate audio interface.');
  }
  internal();
  line = stream;
  connect(line, 1);
  $('routing').textContent = 'Carrier · Live input';
  controls();
  say('Live carrier. Built-in synth disconnects this input.');
});
function releaseAll() {
  stop();
  internal();
  if (recorder?.state === 'recording') recorder.stop();
}
window.onpagehide = releaseAll;
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (mic || line || recorder)) releaseAll();
});
async function hit(id, n, v = 0.93) {
  if (recorder) return;
  if (carrier || line) return say('External pitch. Choose Built-in synth to play the keyboard.');
  fingers.set(id, [n, v]);
  if (hold) latch = [...fingers.values()];
  sync();
  if (dry) {
    dry = false;
    post({ dry });
    controls();
  }
  if (!mode) {
    try {
      await init();
      if (mode || recorder) return;
      if (!clip) {
        loop = true;
        post({ loop });
        gate = true;
        useClip(makeDemoVowel(ctx.sampleRate, 4), 'Keyboard vowel');
      } else {
        pos = 0;
        play();
      }
    } catch (e) {
      say(e.message);
    }
  }
}
function release(id) {
  fingers.delete(id);
  sync();
}
function reset() {
  $('bend').value = 0;
  fingers.clear();
  hold = false;
  latch = [];
  pressed('hold', false);
  sync();
}
$('reset').onclick = reset;
$('hold').onclick = () => {
  hold = !hold;
  latch = [...fingers.values()];
  pressed('hold', hold);
  sync();
};
function keyboard() {
  kb.replaceChildren();
  let white = 0;
  letters.forEach((s, j) => {
    const key = document.createElement('button'),
      n = base + j,
      black = nameOf(n).includes('♯');
    key.dataset.n = n;
    key.textContent = s;
    key.title = nameOf(n);
    key.setAttribute('aria-label', nameOf(n) + ' ' + s);
    key.className = black ? 'black' : 'white';
    key.style.left = ((white - (black ? 0.31 : 0)) * 100) / 15 + '%';
    key.style.width = ((black ? 0.62 : 1) * 100) / 15 + '%';
    if (!black) white++;
    key.onpointerdown = (e) => {
      e.preventDefault();
      key.setPointerCapture(e.pointerId);
      hit('p' + e.pointerId, n);
    };
    key.onpointermove = (e) => {
      const id = 'p' + e.pointerId;
      if (!fingers.has(id)) return;
      const b = document.elementFromPoint(e.clientX, e.clientY);
      if (b?.dataset.n && +b.dataset.n !== fingers.get(id)[0]) hit(id, +b.dataset.n);
    };
    key.onpointerup = key.onpointercancel = key.onlostpointercapture = (e) => release('p' + e.pointerId);
    key.onclick = (e) => {
      if (!e.detail) {
        hit('a' + n, n);
        setTimeout(() => release('a' + n), 650);
      }
    };
    kb.append(key);
  });
  sync();
}
$('up').onclick = () => {
  reset();
  base = Math.min(72, base + 12);
  keyboard();
};
$('down').onclick = () => {
  reset();
  base = Math.max(24, base - 12);
  keyboard();
};
window.addEventListener('keydown', (e) => {
  if (
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.repeat ||
    e.target.matches('select,input[type=text],input[type=number]')
  )
    return;
  const k = e.key.toUpperCase(),
    j = letters.indexOf(k),
    offset = j < 0 ? keyCodes.indexOf(k) : j;
  if (offset >= 0 && k.length === 1) {
    e.preventDefault();
    hit(e.code, base + offset);
  }
  if (e.key === 'Escape') reset();
});
window.addEventListener('keyup', (e) => {
  if (fingers.has(e.code)) release(e.code);
});
window.onblur = () => {
  fingers.clear();
  sync();
};
$('midi').onclick = async () => {
  try {
    const access = await navigator.requestMIDIAccess();
    const bind = () => {
      for (const port of access.inputs.values())
        port.onmidimessage = ({ data: [cmd, n, v] }) => {
          if ((cmd & 240) === 224) {
            $('bend').value = (n + 128 * v - 8192) / 4096;
            sync();
          }
          if ((cmd & 240) === 176 && n === 1) {
            $('vib').value = (v * 80) / 127;
            sync();
          }
          const id = port.id + '-' + (cmd & 15) + '-' + n;
          if ((cmd & 240) === 144 && v) hit(id, n, v / 127);
          else if ([128, 144].includes(cmd & 240)) release(id);
          if ((cmd & 240) === 176 && [120, 123].includes(n)) reset();
        };
      say(access.inputs.size ? 'MIDI connected. Play a note.' : 'Waiting for a MIDI keyboard…');
    };
    access.onstatechange = () => {
      reset();
      bind();
    };
    bind();
  } catch {
    say('MIDI unavailable. Use the keys below.');
  }
};
for (const id of ['bend', 'vib', 'shift', 'glide'])
  $(id).oninput = () => {
    if (id === 'glide') {
      legato = true;
      pressed('legato', true);
    }
    sync();
  };
$('bend').onpointerup = $('bend').onpointercancel = () => {
  $('bend').value = 0;
  sync();
};
$('freeze').onclick = () => {
  freeze = !freeze;
  pressed('freeze', freeze);
  sync();
  say(freeze ? 'Freezing the current or next voiced sound.' : 'Following the voice.');
};
$('legato').onclick = () => {
  legato = !legato;
  pressed('legato', legato);
  sync();
  say(legato ? 'Solo · Overlap notes to slide between them.' : 'Polyphonic keyboard.');
};
$('arm').onclick = safe(async () => {
  if (seqStart !== null) {
    stop();
    return;
  }
  if (recorder || mic || line || carrier) return say('Choose the built-in synth and a vocal clip first.');
  await init();
  stop();
  reset();
  gate = true;
  if (!clip) {
    clip = makeDemoVowel(ctx.sampleRate, 4);
    post({ clip });
    waveform();
    $('name').textContent = 'Keyboard vowel';
  }
  pos = 0;
  oldLoop = loop;
  loop = true;
  post({ loop });
  dry = false;
  events = [];
  edit();
  seqStart = ctx.currentTime;
  $('arm').textContent = 'Finish keys';
  pressed('arm', true);
  play();
  say('Play your part. Finish keys opens the editable score.');
});
$('insert').onclick = () => {
  if (seqStart !== null) return;
  events.push({
    time: Math.max(0, ...events.map((x) => x.time)) + 0.25,
    data: { notes: [[60, 0.9]], ...expression() },
  });
  edit();
};
async function renderScore() {
  if (!events.length || seqStart !== null || mic || recorder) throw Error('Finish recording a part first.');
  await init();
  stop();
  const input = clip || makeDemoVowel(ctx.sampleRate, 4);
  const seconds = Math.min(300, Math.max(duration, ...events.map((x) => x.time + 0.25)));
  return renderPerformance(
    input,
    ctx.sampleRate,
    events.map((e) => ({ time: e.time, ...e.data })),
    config(),
    seconds,
  );
}
$('replay').onclick = safe(async () => {
  if (preview) return stopPreview();
  const y = await renderScore(),
    buf = ctx.createBuffer(1, y.length, ctx.sampleRate);
  buf.copyToChannel(y, 0);
  preview = ctx.createBufferSource();
  preview.buffer = buf;
  preview.connect(ctx.destination);
  preview.onended = () => {
    preview = null;
    $('replay').textContent = 'Replay';
  };
  preview.start();
  $('replay').textContent = 'Stop replay';
});
$('wavSeq').onclick = safe(async () =>
  downloadWav(await renderScore(), ctx.sampleRate, 'VoiceBox-score.wav'),
);
$('storeSeq').onclick = () => {
  const link = document.createElement('a');
  link.download = 'VoiceBox.json';
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify({ duration, events })], { type: 'application/json' }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  say('Score saved. Reload the same vocal separately.');
};
$('openSeq').onclick = () => $('scoreFile').click();
$('scoreFile').onchange = safe(async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || seqStart !== null) return;
  const score = JSON.parse(await file.text());
  const next = score.events.slice(0, 20000).map(({ time, data: d }) => ({
    time: limit(time, 0, 300),
    data: {
      notes: d.notes.slice(0, 8).map(([n, v]) => [Math.round(limit(n, 0, 127)), limit(v, 0, 1)]),
      style: Math.round(limit(d.style ?? style, 0, 7)),
      mix: limit(d.mix ?? 0.12, 0, 1),
      bend: limit(d.bend ?? 0, -2, 2),
      glide: limit(d.glide ?? 0, 0, 240),
      vibrato: limit(d.vibrato ?? 0, 0, 80),
      shift: limit(d.shift ?? 0, -12, 12),
      freeze: !!d.freeze,
    },
  }));
  duration = limit(score.duration, 0, 300);
  events = next;
  edit();
  say('Score loaded. Replay uses the current vocal or built-in vowel.');
});
keyboard();
for (const el of [$('pitch'), $('clear')]) {
  let at, value;
  el.onpointerdown = (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    at = e.clientY;
    value = +el.value;
  };
  el.onpointermove = (e) => {
    if (el.hasPointerCapture(e.pointerId)) {
      el.value = value + ((at - e.clientY) * (el.max - el.min)) / 135;
      sync();
    }
  };
  el.onlostpointercapture = () => {
    if (+el.value !== value) sync();
  };
  el.title = 'Drag up or down. Use arrow keys for fine control.';
}
for (const id of ['pitch', 'clear']) $(id).oninput = sync;
patches.forEach(([label, root, , mix], i) => {
  const btn = document.createElement('button');
  btn.textContent = label;
  btn.setAttribute('aria-pressed', String(i === 0));
  btn.onclick = () => {
    style = i;
    $('pitch').value = root;
    $('clear').value = mix;
    for (const b of $('styles').children) b.setAttribute('aria-pressed', String(b === btn));
    sync();
    if (clip && !mode && !recorder) {
      pos = 0;
      play();
    }
    say(
      i === 2
        ? 'Valve guitar · Play notes and sing wah, ee, oh into Live mic.'
        : label + ' · ' + (gate ? 'Hold a key to play.' : 'Automatic harmony ready.'),
    );
  };
  $('styles').append(btn);
});
controls();

// The local Atelier Voice host embeds the portable keyboard on the same origin.
if (window.parent !== window) {
  window.loadAtelier = load;
  window.pauseAtelier = stop;
}
