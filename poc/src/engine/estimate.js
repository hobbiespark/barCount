// Estimates the current tempo and beat positions from the model output (beat and downbeat logits per frame).
// 모델 출력(프레임마다 박과 첫 박의 로짓)에서 지금의 템포와 박 위치를 추정한다.

import { FPS } from "./spectrogram.js";

export const MIN_BPM = 55;
export const MAX_BPM = 300;

// Seconds. Live tempo drifts, so only the most recent section is used.
// 초. 연주 템포가 흔들리므로 최근 구간만 쓴다.
const LOOKBACK = 7;
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

/**
 * Picks points where the logit is above 0 and is the largest within 3 frames on either side. Times are interpolated between frames.
 * 로짓이 0보다 크고 앞뒤 3프레임에서 가장 큰 지점을 고른다. 시간은 프레임 사이까지 보간한다.
 */
export function pickPeaks(logits) {
  const peaks = [];
  for (let i = 0; i < logits.length; i++) {
    const v = logits[i];
    if (v <= 0) continue;
    let isPeak = true;
    for (let d = -3; d <= 3 && isPeak; d++) {
      const w = logits[i + d];
      if (d !== 0 && w !== undefined && (d < 0 ? w >= v : w > v)) isPeak = false;
    }
    if (!isPeak) continue;
    const left = logits[i - 1] ?? v;
    const right = logits[i + 1] ?? v;
    const curve = left - 2 * v + right;
    const shift = curve < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / curve)) : 0;
    peaks.push({ frame: i + shift, weight: sigmoid(v) });
  }
  return peaks;
}

/**
 * @param {Float32Array} beat Beat logits.
 *   박 로짓
 * @param {Float32Array} downbeat Downbeat logits.
 *   첫 박 로짓
 * @param {number} startTime Time of the first frame, in seconds.
 *   첫 프레임의 시각(초)
 * @returns {null | {time:number, period:number, confidence:number, downbeats:(t:number, tol:number)=>number}}
 *   time is the time of the beat nearest to the end of the window.
 *   time은 창의 끝에 가장 가까운 박의 시각
 */
export function estimateBeat(beat, downbeat, startTime) {
  const endFrame = beat.length - 1;
  const firstFrame = Math.max(0, endFrame - LOOKBACK * FPS);
  const peaks = pickPeaks(beat).filter((p) => p.frame >= firstFrame);
  if (peaks.length < 5) return null;

  const total = peaks.reduce((s, p) => s + p.weight, 0);
  const span = peaks.at(-1).frame - peaks[0].frame;
  let best = null;

  // Try different anchor peaks and tempos, and measure how well the grid and the peaks match each other.
  // Using both precision and recall naturally penalizes half and double tempos.
  // 기준점이 되는 봉우리와 템포를 바꿔 가며, 격자와 봉우리가 서로 얼마나 맞는지 잰다.
  // 정밀도와 재현율을 함께 보므로 절반이나 두 배 템포가 저절로 불리해진다.
  const anchors = peaks.slice(-4);
  const minPeriod = (60 / MAX_BPM) * FPS;
  const maxPeriod = (60 / MIN_BPM) * FPS;
  for (let period = minPeriod; period <= maxPeriod; period *= 1.006) {
    const gridCount = span / period + 1;
    if (gridCount < 4) break;
    for (const anchor of anchors) {
      let hit = 0;
      for (const p of peaks) {
        const k = Math.round((p.frame - anchor.frame) / period);
        const error = p.frame - anchor.frame - k * period;
        const width = 1.2 + 0.12 * Math.min(Math.abs(k), 12);
        hit += p.weight * Math.exp(-0.5 * (error / width) ** 2);
      }
      const precision = Math.min(1, hit / gridCount);
      const recall = hit / total;
      const score = (2 * precision * recall) / (precision + recall + 1e-9);
      if (!best || score > best.score) best = { score, period, anchor: anchor.frame };
    }
  }
  if (!best) return null;

  // Refine with a line fit that gives more weight to recent peaks.
  // 최근 봉우리에 무게를 더 주는 직선 맞춤으로 다듬는다.
  let { period, anchor } = best;
  for (let pass = 0; pass < 3; pass++) {
    let sw = 0, sk = 0, st = 0, skk = 0, skt = 0;
    for (const p of peaks) {
      const k = Math.round((p.frame - anchor) / period);
      const error = p.frame - anchor - k * period;
      if (Math.abs(error) > period * 0.2) continue;
      const w = p.weight * Math.exp((p.frame - endFrame) / (4 * FPS));
      sw += w; sk += w * k; st += w * p.frame; skk += w * k * k; skt += w * k * p.frame;
    }
    const det = sw * skk - sk * sk;
    if (det < 1e-6) break;
    period = (sw * skt - sk * st) / det;
    anchor = (st - period * sk) / sw;
  }
  if (!(period >= minPeriod * 0.95 && period <= maxPeriod * 1.05)) return null;

  const latest = anchor + Math.round((endFrame - anchor) / period) * period;
  return {
    time: startTime + latest / FPS,
    period: period / FPS,
    confidence: best.score,
    /**
     * Highest downbeat probability within tol seconds of time t, or -1 outside the window.
     * 시각 t 주변 tol초 안에서 가장 큰 첫 박 확률. 창 밖이면 -1
     */
    downbeats(t, tol) {
      const from = Math.ceil((t - tol - startTime) * FPS);
      const to = Math.floor((t + tol - startTime) * FPS);
      if (from < 0 || to >= downbeat.length) return -1;
      let max = 0;
      for (let i = from; i <= to; i++) max = Math.max(max, sigmoid(downbeat[i]));
      return max;
    },
    windowStart: startTime,
    windowEnd: startTime + endFrame / FPS,
  };
}

/**
 * Extracts the downbeat probabilities of recent beats from an estimate, in a form that can be sent to another thread.
 * 추정값에서 최근 박들의 첫 박 확률을 뽑아 다른 스레드로 넘길 수 있는 형태로 만든다.
 */
export function serializeEstimate(est) {
  const beats = [];
  // Sample every half beat so that counting at double tempo can use them too.
  // 두 배 템포로 세는 경우도 쓸 수 있게 반 박 간격으로 뽑는다.
  const step = est.period / 2;
  for (let t = est.time; t > est.windowStart; t -= step) {
    const p = est.downbeats(t, Math.min(0.05, step * 0.4));
    if (p >= 0) beats.push({ time: t, downbeat: p });
  }
  return { time: est.time, period: est.period, confidence: est.confidence, beats };
}
