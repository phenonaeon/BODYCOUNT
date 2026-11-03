// Page side of tools/audio/browser.mts: renders the real bus graph
// (src/audio, transpiled to /build) in OfflineAudioContexts and asserts on
// the samples. Also a manual listening bench (buttons in offline.html).
// Plain JS on purpose: it is a test page, outside the app's build.

import { AudioBus } from '/build/bus.js';
import { createAudio } from '/build/index.js';
import { createSoundSwitch } from '/build/consent.js';
import { biquad, createRandom, dbToGain, filterInPlace } from '/build/dsp.js';
import { ringLevelDb } from '/build/ring.js';
import { BUS_LATENCY_S, BUS_LEVELS } from '/build/bus.js';

const SR = 48000;
const LISTENER = { position: [0, 1.6, 0], forward: [0, 0, -1], up: [0, 1, 0] };
const CEILING = dbToGain(-1); // -1 dBFS

const dB = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : String(x));

/** 1,000 impacts over 10 s, rate rising linearly 20/s → 180/s, 3-40 m from the listener (same law as audio.mts). */
function storm(seed, n = 1000, seconds = 10) {
  const rnd = createRandom(seed);
  const a = 20, b = 16;
  const total = a * seconds + (b * seconds * seconds) / 2;
  const hits = [];
  for (let i = 0; i < n; i++) {
    const q = ((i + rnd()) / n) * total;
    const t = (-a + Math.sqrt(a * a + 2 * b * q)) / b;
    const r = 3 + 37 * Math.sqrt(rnd());
    const th = rnd() * 2 * Math.PI;
    hits.push({ t, mass: 45 + 50 * rnd(), speed: 3 + 17 * rnd(), surface: rnd() < 0.7 ? 'pile' : 'ground', position: [r * Math.cos(th), 0.5 + 3 * rnd(), r * Math.sin(th)], seed: i });
  }
  return hits;
}

/**
 * Renders `seconds` of the bus. `setup` runs at t = 0 (listener, ring, mute,
 * aftermath...). Impacts are fed the way the realtime path feeds them: in
 * 50 ms chunks just ahead of the render clock (OfflineAudioContext.suspend),
 * not all scheduled up front, so automation timelines stay as short as they
 * would live and the render time is a fair CPU figure.
 */
async function render(seconds, setup, { hits = [], until = Infinity, bus: busOptions = {} } = {}) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * SR), SR);
  const bus = new AudioBus(ctx, { logVoices: true, ...busOptions });
  bus.setListener(LISTENER, 0);
  setup(bus, ctx);
  const list = hits.filter((h) => h.t < until);
  const CHUNK = 0.05;
  let k = 0;
  const pump = (t) => {
    while (k < list.length && list[k].t < t + CHUNK) {
      bus.impact(list[k], Math.max(list[k].t, ctx.currentTime));
      k++;
    }
  };
  pump(0);
  const last = list.length > 0 ? list[list.length - 1].t : 0;
  for (let t = CHUNK; t <= last && t < seconds; t += CHUNK) {
    const at = t;
    void ctx.suspend(at).then(() => {
      pump(at);
      return ctx.resume();
    });
  }
  const t0 = performance.now();
  const buf = await ctx.startRendering();
  return { buf, bus, ms: performance.now() - t0, ch: [buf.getChannelData(0), buf.getChannelData(1)] };
}

/** Energy above ~1.5 kHz (where heads shadow; below it HRTF level differences are small). */
function highRms(x) {
  const y = x.slice();
  const c = biquad('highpass', 1500, Math.SQRT1_2, SR);
  filterInPlace(y, c);
  filterInPlace(y, c);
  let s = 0;
  for (const v of y) s += v * v;
  return Math.sqrt(s / y.length);
}

function stats(ch, from = 0, to = Infinity) {
  let peak = 0, sum = 0, n = 0, nan = 0, overKnee = 0;
  for (const x of ch) {
    const end = Math.min(x.length, Math.round(to * SR));
    for (let i = Math.max(0, Math.round(from * SR)); i < end; i++) {
      const v = x[i];
      if (!Number.isFinite(v)) nan++;
      const a = Math.abs(v);
      if (a > peak) peak = a;
      if (a > BUS_LEVELS.ceilingKnee) overKnee++;
      sum += v * v;
      n++;
    }
  }
  return { peak, rms: n > 0 ? Math.sqrt(sum / n) : 0, nan, overKnee, n };
}

function maxOverlap(log) {
  const ev = [];
  for (const v of log) {
    if (v.endS > v.startS) {
      ev.push([v.startS, 1]);
      ev.push([v.endS, -1]);
    }
  }
  ev.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  let cur = 0, max = 0;
  for (const [, d] of ev) {
    cur += d;
    max = Math.max(max, cur);
  }
  return max;
}

window.runOfflineTests = async () => {
  const out = [];
  const check = (ok, what) => out.push({ ok: Boolean(ok), what });
  const info = (what) => out.push({ ok: null, what });
  const hits = storm(42);

  info('# offline render: 1,000 impacts in 10 s');
  const A = await render(12, () => {}, { hits });
  const sA = stats(A.ch);
  info(`rendered 12 s in ${A.ms.toFixed(0)} ms (${(12000 / A.ms).toFixed(1)}× realtime); voices ${A.bus.stats.voices}, steals ${A.bus.stats.steals}, folded ${A.bus.stats.folded}`);
  check(sA.nan === 0, 'no NaN or infinite samples');
  check(sA.peak <= CEILING, `no clipping: peak ${f1(dB(sA.peak))} dBFS (≤ -1 dBFS)`);
  check(sA.overKnee / sA.n < 0.001, `the ceiling shaper barely works: ${(100 * sA.overKnee / sA.n).toFixed(3)}% of samples above its linear range (the limiter does the job)`);
  const overlap = maxOverlap(A.bus.voiceLog);
  check(overlap <= 16 && A.bus.voiceLog.length === A.bus.stats.voices, `at most 16 voices at once in the rendered graph (max ${overlap}, ${A.bus.voiceLog.length} voices logged)`);
  const windows = [];
  for (let s = 0; s < 10; s++) windows.push(stats(A.ch, s, s + 1).rms);
  info(`mix RMS per second (dBFS): ${windows.map((r) => f1(dB(r))).join(' ')}`);

  const idle = await render(12, () => {});
  const witness = storm(9, 96, 12).map((h, i) => ({ ...h, t: (i + 0.5) / 8 }));
  const W = await render(12, () => {}, { hits: witness });
  info(`render cost (headless, this machine): idle graph ${(12000 / idle.ms).toFixed(1)}× realtime, witness pace 8/s ${(12000 / W.ms).toFixed(1)}×, the 1,000-impact storm ${(12000 / A.ms).toFixed(1)}×`);
  check(stats(W.ch).peak <= CEILING && W.bus.stats.folded === 0, `witness pace (8/s): every impact a voice, peak ${f1(dB(stats(W.ch).peak))} dBFS`);

  info('# the bed alone (impact voices muted)');
  const B = await render(12, (bus) => {
    bus.gains.impacts.gain.value = 0;
  }, { hits });
  const bedWin = [];
  for (let s = 0; s < 10; s++) bedWin.push(stats(B.ch, s, s + 1).rms);
  info(`bed RMS per second (dBFS): ${bedWin.map((r) => f1(dB(r))).join(' ')}`);
  const early = dB((bedWin[1] + bedWin[2] + bedWin[3]) / 3), late = dB((bedWin[7] + bedWin[8] + bedWin[9]) / 3);
  check(late > early + 3, `bed level rises with the impact rate: ${f1(early)} dBFS at 1-4 s (~45/s) → ${f1(late)} dBFS at 7-10 s (~150/s)`);
  const tail = stats(B.ch, 11.5, 12).rms;
  check(dB(tail) < late - 6, `the bed dies away once impacts stop (amplitude τ ≈ 1.7 s): ${f1(dB(tail))} dBFS at 11.5-12 s`);

  info('# mute');
  const C = await render(6, (bus) => bus.setMuted(true, 0), { hits, until: 6 });
  const sC = stats(C.ch, BUS_LEVELS.muteRampS);
  check(sC.peak === 0, `muted from t = 0: every sample after the ${BUS_LEVELS.muteRampS * 1000} ms ramp is exactly 0 (peak ${sC.peak})`);
  const D = await render(6, (bus) => bus.setMuted(true, 3), { hits, until: 6 });
  check(stats(D.ch, 0, 3).peak > 0.01 && stats(D.ch, 3 + BUS_LEVELS.muteRampS).peak === 0, 'muted at 3 s: sound before, digital silence from 3.03 s');

  info('# aftermath');
  let plan = null;
  const E = await render(10, (bus) => {
    plan = bus.aftermath({}, 5);
  }, { hits, until: 6 });
  const silentFrom = plan.silentAtS + BUS_LATENCY_S; // the compressors' lookahead
  check(stats(E.ch, 5, plan.fadeStartS).rms > 1e-3, `impacts continue through the ${f1(plan.fadeStartS - 5)} s hold`);
  check(stats(E.ch, silentFrom).peak === 0, `event concluded at 5 s: digital silence from ${f1(plan.silentAtS)} s (+${BUS_LATENCY_S * 1000} ms compressor lookahead); peak after ${stats(E.ch, silentFrom).peak}`);
  check(E.bus.stats.dropped > 0, `impacts after the duck starts are dropped (${E.bus.stats.dropped})`);
  const F = await render(10, (bus) => {
    bus.setRingCount(20000, 0);
    bus.setAmbience(0.5, 0, 0);
    plan = bus.aftermath({}, 5);
  }, { hits, until: 5 });
  check(stats(F.ch, plan.silentAtS + 0.5).rms > 1e-4, `by default wind and ring remain after the aftermath (RMS ${f1(dB(stats(F.ch, plan.silentAtS + 0.5).rms))} dBFS)`);
  const G = await render(10, (bus) => {
    bus.setRingCount(20000, 0);
    bus.setAmbience(0.5, 0, 0);
    plan = bus.aftermath({ ring: true, ambience: true }, 5);
  }, { hits, until: 5 });
  check(stats(G.ch, plan.silentAtS + BUS_LATENCY_S).peak === 0, `aftermath with ring and ambience included: total digital silence from ${f1(plan.silentAtS)} s`);

  info('# ring sub-bass');
  const ringRms = async (count) => (await render(9, (bus) => bus.setRingCount(count, 0))).ch;
  const r0 = stats(await ringRms(0)).peak;
  const rB = stats(await ringRms(20000), 4).rms;
  const rT = stats(await ringRms(1816114332), 4).rms;
  check(r0 === 0, 'ring at a count of 0 is digital silence');
  const want = ringLevelDb(1816114332) - ringLevelDb(20000);
  check(Math.abs(dB(rT) - dB(rB) - want) < 2, `ring level follows the log law: 20,000 → ${f1(dB(rB))} dBFS, 1.82 billion → ${f1(dB(rT))} dBFS (Δ ${f1(dB(rT) - dB(rB))} dB, law ${f1(want)} dB)`);

  info('# HRTF direction');
  const one = { mass: 75, speed: 14, surface: 'ground', seed: 3 };
  const side = async (forward) => {
    const r = await render(1.5, (bus) => {
      bus.setListener({ ...LISTENER, forward }, 0);
      bus.impact({ ...one, position: [3, 1.6, 0] }, 0.1);
    });
    return [highRms(r.ch[0]), highRms(r.ch[1])];
  };
  const [l1, r1] = await side([0, 0, -1]);
  check(dB(r1) - dB(l1) > 3, `facing -Z, a body 3 m to the east (+X) is in the right ear (above 1.5 kHz): R - L = ${f1(dB(r1) - dB(l1))} dB`);
  const [l2, r2] = await side([0, 0, 1]);
  check(dB(l2) - dB(r2) > 3, `turned to face +Z, the same body is in the left ear (above 1.5 kHz): L - R = ${f1(dB(l2) - dB(r2))} dB`);
  const [l3, r3] = await side([1, 0, 0]);
  check(Math.abs(dB(l3) - dB(r3)) < 3, `facing it (+X), it is centred: |L - R| = ${f1(Math.abs(dB(l3) - dB(r3)))} dB`);

  info('# determinism');
  const short = hits.filter((h) => h.t < 2);
  const X = await render(3, () => {}, { hits: short });
  const Y = await render(3, () => {}, { hits: short });
  let maxDiff = 0;
  for (let c = 0; c < 2; c++) for (let i = 0; i < X.ch[c].length; i++) maxDiff = Math.max(maxDiff, Math.abs(X.ch[c][i] - Y.ch[c][i]));
  // Chromium's renderer is not bit-exact run to run (float rounding, ~1e-7); the stream itself is.
  check(maxDiff < 1e-5, `the same impact stream renders the same twice, to ${f1(dB(maxDiff))} dBFS (float rounding)`);
  return out;
};

// ---------------------------------------------------------------------------
// The realtime contract: no AudioContext before a gesture; resume() inside one.

let constructed = 0;
const Native = window.AudioContext;
window.AudioContext = class extends Native {
  constructor(...args) {
    super(...args);
    constructed++;
  }
};

const audio = createAudio();
window.audio = audio;
const logEl = document.getElementById('log');
const log = (t) => {
  if (logEl) logEl.textContent = `${t}\n${logEl.textContent}`.slice(0, 4000);
};

window.gestureBefore = () => {
  const out = [{ ok: null, what: '# sound off until a gesture' }];
  audio.impact({ mass: 70, speed: 12, position: [0, 0, -5], surface: 'ground' });
  audio.setRingLevel(20000);
  out.push({ ok: audio.state === 'off' && constructed === 0, what: `createAudio() starts off and builds no AudioContext (state ${audio.state}, contexts ${constructed}); calls before start are no-ops` });
  out.push({ ok: audio.stats() === null, what: 'no graph exists before the gesture' });
  return out;
};

document.getElementById('start')?.addEventListener('click', () => {
  void audio.resume().then((ok) => log(`resume → ${ok ? 'running' : audio.state}`));
});

window.gestureAfter = async () => {
  const out = [];
  for (let i = 0; i < 50 && audio.state === 'off'; i++) await new Promise((r) => setTimeout(r, 20));
  out.push({ ok: constructed === 1 && (audio.state === 'running' || audio.state === 'suspended'), what: `resume() from a click builds one context (state ${audio.state})` });
  audio.setListener(LISTENER);
  audio.impact({ mass: 70, speed: 12, position: [0, 0, -5], surface: 'ground' });
  const s = audio.stats();
  out.push({ ok: s !== null && (audio.state !== 'running' || s.voices === 1), what: `an impact after start reaches the bus (voices ${s?.voices ?? 'n/a'})` });
  audio.mute();
  audio.impact({ mass: 70, speed: 12, position: [0, 0, -5], surface: 'ground' });
  out.push({ ok: audio.muted && audio.stats()?.voices === s?.voices, what: 'muted: impacts are not synthesised at all' });
  await audio.dispose();
  out.push({ ok: audio.state === 'closed', what: 'dispose() closes the context' });
  return out;
};

// A stored "on" (consent.ts): nothing until the first gesture anywhere, then one context.
// Runs after gestureAfter, so the #start click above is not its gesture.
const memory = new Map([['bodycount.sound', 'on']]);
const store = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) };
let storedAudio = null;
let storedSwitch = null;
let builtBefore = 0;
window.switchBefore = () => {
  builtBefore = constructed;
  storedAudio = createAudio();
  storedSwitch = createSoundSwitch(storedAudio, { initial: 'on', store, gestureTarget: window });
  storedAudio.setAmbience(0.3);
  return [
    { ok: null, what: '# a stored "on" waits for a gesture' },
    { ok: constructed === builtBefore && storedAudio.state === 'off' && storedSwitch.choice === 'on', what: `stored "on": no AudioContext before a gesture (contexts ${constructed - builtBefore})` },
  ];
};
window.switchAfter = async () => {
  const out = [];
  for (let i = 0; i < 50 && storedAudio.state === 'off'; i++) await new Promise((r) => setTimeout(r, 20));
  out.push({ ok: constructed === builtBefore + 1 && storedAudio.state !== 'off' && !storedAudio.muted, what: `the first click anywhere starts it: one context (state ${storedAudio.state}), unmuted` });
  const s = storedAudio.stats();
  out.push({ ok: s !== null && typeof s.bedDb === 'number' && !(s.bedDb > -60), what: `stats() reports the bed level for a HUD (${String(s?.bedDb)} dB with no impacts)` });
  storedSwitch.set(false);
  out.push({ ok: storedAudio.muted && memory.get('bodycount.sound') === 'off', what: 'the toggle off mutes and saves "off"' });
  storedSwitch.hold('paused', true);
  storedSwitch.set(true);
  out.push({ ok: storedAudio.muted && memory.get('bodycount.sound') === 'on', what: 'on while paused: saved "on", still silent until the pause lifts' });
  storedSwitch.hold('paused', false);
  out.push({ ok: !storedAudio.muted, what: 'pause lifted: audible' });
  storedSwitch.dispose();
  await storedAudio.dispose();
  return out;
};

// ---------------------------------------------------------------------------
// Listening bench (manual; AUDIO_KEEP_OPEN=1 node tools/audio/browser.mts).

let wind = false;
document.querySelectorAll('[data-play]').forEach((b) =>
  b.addEventListener('click', async () => {
    if (audio.state === 'closed') return log('reload the page (the test run closed this context)');
    if (audio.state === 'off') await audio.resume();
    audio.setListener(LISTENER);
    const kind = b.dataset.play;
    const rnd = createRandom(Math.floor(Math.random() * 1e9));
    const one = (surface) => audio.impact({ mass: 60 + 30 * rnd(), speed: 8 + 10 * rnd(), surface, position: [8 * (rnd() - 0.5), 1, -6 - 10 * rnd()] });
    if (kind === 'ground' || kind === 'pile') one(kind);
    else if (kind === 'witness' || kind === 'thousand') {
      audio.beginEvent();
      const list = kind === 'witness' ? storm(Math.floor(rnd() * 1e9), 80, 10).map((h, i) => ({ ...h, t: (i + rnd()) / 8 })) : storm(Math.floor(rnd() * 1e9));
      const t0 = performance.now();
      for (const h of list) setTimeout(() => audio.impact(h), h.t * 1000);
      log(`${list.length} impacts over ${f1(list[list.length - 1].t)} s`);
      setTimeout(() => log(JSON.stringify(audio.stats())), (list[list.length - 1].t + 0.5) * 1000);
      void t0;
    } else if (kind === 'wind') {
      wind = !wind;
      audio.setAmbience(wind ? 0.5 : 0);
    } else if (kind === 'aftermath') log(`silent in ${f1(audio.aftermath() ?? NaN)} s`);
  }),
);
document.querySelectorAll('[data-ring]').forEach((b) =>
  b.addEventListener('click', async () => {
    if (audio.state === 'off') await audio.resume();
    audio.setRingLevel(Number(b.dataset.ring));
    log(`ring count ${b.dataset.ring}`);
  }),
);
document.getElementById('mute')?.addEventListener('click', () => {
  audio.setMuted(!audio.muted);
  log(audio.muted ? 'muted' : 'unmuted');
});
