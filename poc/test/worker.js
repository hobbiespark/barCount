import { loadModel } from "../src/engine/model.js";
import { Tracker } from "../src/engine/tracker.js";
import { BeatClock } from "../src/engine/clock.js";
import { MelBank, SAMPLE_RATE, HOP, N_MELS } from "../src/engine/spectrogram.js";
import { synthSwing } from "./swing-synth.js";

const CHUNK = 1024;
// The test assumes that estimates arrive this late.
// 추정이 이만큼 늦게 도착한다고 보고 시험한다
const RESULT_DELAY = 0.5;
// Seconds. Scoring starts after this.
// 초. 이 뒤부터 채점
const WARMUP = 9;
const MARK_AT = 9;

async function checkMel(melWeights) {
  const reference = new Float32Array(await (await fetch(new URL("mel_reference.bin", import.meta.url))).arrayBuffer());
  const signal = new Float32Array(SAMPLE_RATE);
  let state = 1;
  for (let i = 0; i < signal.length; i++) {
    state = (state * 48271) % 2147483647;
    const t = i / SAMPLE_RATE;
    signal[i] = 0.3 * Math.sin(2 * Math.PI * 110 * t) + 0.2 * Math.sin(2 * Math.PI * 1760 * t) + 0.1 * (state / 2147483647 - 0.5);
  }
  const bank = new MelBank(melWeights);
  const mel = new Float32Array(N_MELS);
  let worst = 0;
  for (let f = 0; f < reference.length / N_MELS; f++) {
    bank.frame(signal, f * HOP, mel, 0);
    for (let m = 0; m < N_MELS; m++) worst = Math.max(worst, Math.abs(Math.log1p(1000 * mel[m]) - reference[f * N_MELS + m]));
  }
  return worst;
}

async function runSong(song, { runModel, melWeights }, options) {
  const { samples, beats } = synthSwing(song);
  const tracker = new Tracker(melWeights, runModel, options);
  // Run two clocks on the same estimates. One is automatic. On the other, "This is 1" is pressed on the first beat 1 after MARK_AT seconds.
  // 같은 추정으로 시계 두 개를 돌린다. 하나는 자동, 하나는 MARK_AT초 뒤 첫 박에 "지금이 1"을 누른다.
  const clock = new BeatClock();
  const marked = new BeatClock();
  const waiting = [];
  const modelMs = [];
  let firstCount = null;
  let next = 0;
  let scored = 0;
  let onBeat = 0;
  let onBar = 0;
  let markBar = null;
  let markScored = 0;
  let markHeld = 0;
  let tempoOk = 0;
  let runs = 0;
  let fastRuns = 0;

  for (let start = 0; start + CHUNK <= samples.length; start += CHUNK) {
    tracker.push(samples.subarray(start, start + CHUNK));
    const now = (start + CHUNK) / SAMPLE_RATE;
    if (tracker.due) {
      const result = await tracker.analyze();
      if (result.modelMs) modelMs.push(result.modelMs);
      if (!result.silent) {
        runs++;
        if (result.accelerated) fastRuns++;
      }
      waiting.push(result);
    }
    while (waiting.length && waiting[0].now + RESULT_DELAY <= now) {
      const { estimate, now: at } = waiting.shift();
      clock.update(estimate, at);
      marked.update(estimate, at);
      if (clock.running && firstCount === null) firstCount = now;
    }
    while (next < beats.length && beats[next].time <= now) {
      const truth = beats[next++];
      if (markBar === null && truth.time > MARK_AT && truth.beat === 1) {
        // If the tempo was read at half or double, assume the user presses the tempo button first.
        // 템포를 절반이나 두 배로 잡았으면 사용자가 템포 버튼을 먼저 누른다고 본다.
        const factor = 2 ** Math.round(Math.log2(song.bpm / marked.bpm));
        if (marked.running && factor !== 1) marked.scaleTempo(factor, truth.time);
        // Press slightly off the beat, as a person would.
        // 사람이 누르는 것처럼 조금 어긋나게 누른다.
        if (marked.markOne(truth.time + 0.05)) markBar = truth.bar;
      } else if (markBar !== null) {
        markScored++;
        const count = marked.countAt(truth.time + 0.07);
        // Counts as correct only if the bar number continues too, not just the beat number.
        // 박 번호뿐 아니라 마디 번호까지 이어져야 맞은 것으로 본다.
        if (count?.beat === truth.beat && count.bar === truth.bar - markBar) markHeld++;
      }
      if (truth.time < WARMUP) continue;
      scored++;
      if (!clock.running) continue;
      const position = clock.indexAt(truth.time);
      const index = Math.round(position);
      const errorSeconds = Math.abs(position - index) * clock.period;
      const beat = ((((index - clock.barStart) % 4) + 4) % 4) + 1;
      if (errorSeconds < 0.07) onBeat++;
      if (errorSeconds < 0.07 && beat === truth.beat) onBar++;
      if (Math.abs(clock.bpm / song.bpm - 1) < 0.06) tempoOk++;
    }
  }
  modelMs.sort((a, b) => a - b);
  return {
    ...song,
    firstCount,
    foundBpm: Math.round(clock.bpm),
    tempo: tempoOk / scored,
    beat: onBeat / scored,
    bar: onBar / scored,
    held: markScored ? markHeld / markScored : 0,
    fast: runs ? fastRuns / runs : 0,
    modelMs: modelMs[modelMs.length >> 1] ?? 0,
  };
}

onmessage = async ({ data }) => {
  try {
    const model = await loadModel(data.engine);
    const options = { ...model.options, ...data.options };
    postMessage({ type: "info", engine: model.engine, melError: await checkMel(model.melWeights) });
    for (const song of data.songs) postMessage({ type: "song", result: await runSong(song, model, options) });
    postMessage({ type: "done" });
  } catch (error) {
    postMessage({ type: "error", message: String(error?.stack ?? error) });
  }
};
