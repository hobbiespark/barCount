// Synthesizes swing music whose beat and bar times are known. It does not replace real recordings. It only shows whether the engine is broken.
// 정답(박과 마디 시각)을 아는 스윙 음악을 합성한다. 실제 음반을 대신하지는 못하고, 엔진이 망가졌는지 보는 용도다.

import { SAMPLE_RATE } from "../src/engine/spectrogram.js";

function random(seed) {
  let state = seed;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export function synthSwing({ bpm, seconds, seed = 7, drums = true, drift = 0, lead = 0.6, room = false,
  phraseBars = null, songForm = null }) {
  const rand = random(seed);
  const out = new Float32Array(Math.round(seconds * SAMPLE_RATE));

  function add(time, length, fn) {
    const start = Math.round(time * SAMPLE_RATE);
    const count = Math.min(Math.round(length * SAMPLE_RATE), out.length - start);
    for (let i = Math.max(0, -start); i < count; i++) out[start + i] += fn(i / SAMPLE_RATE);
  }
  const tone = (time, note, length, amp, harmonics, decay) => {
    const f = midi(note);
    add(time, length, (t) => {
      let v = 0;
      for (let h = 0; h < harmonics.length; h++) v += harmonics[h] * Math.sin(2 * Math.PI * f * (h + 1) * t);
      return v * amp * Math.min(1, t / 0.006) * Math.exp(-t * decay) * Math.min(1, (length - t) / 0.02);
    });
  };
  const noise = (time, length, amp, decay, bright) => {
    let last = 0;
    add(time, length, (t) => {
      const n = rand() * 2 - 1;
      const v = bright ? n - last : 0.3 * n + 0.7 * last;
      last = bright ? n : v;
      return v * amp * Math.exp(-t * decay);
    });
  };

  const a = [46, 48, 50, 43, 51, 48, 41, 46];
  const b = [47, 47, 54, 54, 49, 49, 44, 44];
  const progressions = {
    aaba: [...a, ...a, ...b, ...a],
    blues12: [46, 46, 46, 46, 51, 51, 46, 46, 53, 51, 46, 53],
  };
  const roots = progressions[songForm] ?? (phraseBars === 8
    ? [46, 50, 51, 43, 48, 41, 46, 41]
    : [46, 51, 46, 46, 51, 51, 46, 43, 48, 41, 46, 41]);
  const accentEvery = songForm ? roots.length : phraseBars;
  const walk = [[0, 4, 7, 9], [0, 2, 4, 7], [12, 10, 7, 4], [0, 7, 9, 10]];

  const beats = [];
  let time = lead;
  for (let k = 0; time < seconds; k++) {
    const period = (60 / bpm) * (1 + drift * Math.sin(k / 9));
    const bar = Math.floor(k / 4);
    const beat = k % 4;
    const root = roots[bar % roots.length];
    const human = () => (rand() - 0.5) * 0.012;
    const swing = period * (bpm > 200 ? 0.6 : 0.66);
    beats.push({ time, bar, beat: beat + 1 });

    tone(time + human(), root - 12 + walk[(bar + (seed % 3)) % 4][beat], period * 0.95, 0.2, [1, 0.5, 0.25, 0.1], 3);
    if (beat === 0) for (const n of [0, 4, 10, 14]) tone(time + human(), root + 12 + n, period * 1.2, 0.05, [1, 0.4, 0.2], 3);
    if (beat === 1) for (const n of [0, 4, 10, 14]) tone(time + swing + human(), root + 12 + n, period * 0.4, 0.045, [1, 0.4, 0.2], 6);
    if (bar % 2 === 0 && beat < 3) tone(time + human(), root + 24 + [7, 10, 9][beat], period * 0.8, 0.06, [1, 0.7, 0.5, 0.3, 0.2], 2);
    if (drums) {
      noise(time + human(), 0.3, 0.07, 14, true);
      if (beat % 2 === 1) {
        noise(time + swing + human(), 0.2, 0.05, 18, true);
        noise(time + human(), 0.05, 0.12, 70, true);
      }
      add(time, 0.15, (t) => 0.12 * Math.sin(2 * Math.PI * (55 * t + 3 * (1 - Math.exp(-t * 40)))) * Math.exp(-t * 25));
      if (beat === 0 && bar % 4 === 0) noise(time, 1.2, 0.09, 4, true);
      if (beat === 0 && accentEvery && bar % accentEvery === 0) noise(time, 0.4, 0.4, 13, true);
    }
    time += period;
  }

  if (room) {
    // Simulates a small microphone picking up a speaker: weak bass, reverberation, noise and a low level.
    // 스피커로 튼 것을 작은 마이크로 듣는 상황: 저음이 약하고, 울림과 잡음이 있고, 소리가 작다.
    for (const [delay, gain] of [[0.023, 0.4], [0.041, 0.3], [0.067, 0.2]]) {
      const d = Math.round(delay * SAMPLE_RATE);
      for (let i = out.length - 1; i >= d; i--) out[i] += gain * out[i - d];
    }
    const a = Math.exp((-2 * Math.PI * 180) / SAMPLE_RATE);
    let x1 = 0;
    let y1 = 0;
    for (let i = 0; i < out.length; i++) {
      const y = a * (y1 + out[i] - x1);
      x1 = out[i];
      y1 = y;
      out[i] = 0.06 * y + 0.0012 * (rand() * 2 - 1);
    }
  }
  return { samples: out, beats };
}
