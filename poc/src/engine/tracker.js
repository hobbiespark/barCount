// Takes audio chunks, runs the model at regular intervals and produces beat estimates.
// The function that runs the model (runModel) is passed in, so the worker and the test page use the same code.
// 소리 조각을 받아 주기적으로 모델을 돌리고 박 추정값을 내는 부분.
// 모델 실행 함수(runModel)를 밖에서 받으므로 작업자(worker)와 시험 페이지가 같은 코드를 쓴다.

import { MelBank, RollingSpectrogram, HOP, SAMPLE_RATE } from "./spectrogram.js";
import { estimateBeat, serializeEstimate } from "./estimate.js";

export const DEFAULTS = {
  windowSeconds: 10,
  minSeconds: 4,
  intervalSeconds: 0.5,
  // Adaptive fast tracing. Kept as options so a slow device or a test can switch it off.
  // 적응형 빠른 추적. 느린 기기나 시험이 끌 수 있도록 옵션으로 둔다.
  adaptive: true,
  // Regular interval 0.5 s -> fast interval 0.25 s once the run has settled.
  // 안정화되면 기본 0.5초 간격을 0.25초로 줄인다.
  fastIntervalSeconds: 0.25,
  // Consecutive normal inferences (an estimate at or above steadyConfidence) needed before speeding up.
  // 빨라지기 전에 필요한 연속 정상 추론 횟수(steadyConfidence 이상인 추정값이 나온 경우)
  steadyRuns: 8,
  steadyConfidence: 0.55,
  // The model must finish within 80 % of the 250 ms fast slot (200 ms), leaving at least 50 ms for audio intake,
  // messages and thermal headroom. The measured GPU run is about 170 ms (docs/summary.md); the CPU run is about 470 ms.
  // 모델이 250 ms 빠른 간격의 80%인 200 ms 안에 끝나야 한다. 나머지 50 ms는 소리 입력·메시지 처리·발열 여유분이다.
  // 실측 GPU 약 170 ms(docs/summary.md), CPU 약 470 ms.
  fastModelMs: 200,
  // Model run times considered for the median. One slow run does not flip the cadence; 3 of 5 do.
  // 중앙값을 낼 때 보는 최근 실행 횟수. 한 번 느려진 것으로는 바뀌지 않고, 5번 중 3번이 느리면 되돌아간다.
  modelTimeWindow: 5,
};

// Number of frames the original inference code discards at each end.
// 원본 추론 코드가 양 끝에서 버리는 프레임 수
const BORDER = 6;
const TARGET_RMS = 0.1;
// About -62 dBFS.
// 약 -62 dBFS
const SILENCE_RMS = 0.0008;

function median(values) {
  if (!values.length) return Infinity;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
}

export class Tracker {
  constructor(melWeights, runModel, options = {}) {
    this.options = { ...DEFAULTS, ...options };
    this.runModel = runModel;
    const frames = Math.round((this.options.windowSeconds * SAMPLE_RATE) / HOP);
    this.spectrogram = new RollingSpectrogram(new MelBank(melWeights), frames);
    this.baseInterval = this.options.intervalSeconds;
    this.intervalSeconds = this.baseInterval;
    this.reset(0);
  }

  reset(startSample) {
    this.spectrogram.reset(startSample);
    this.startSample = startSample;
    this.lastRun = startSample;
    // Back to the regular cadence and forget the steady run count.
    // 기본 간격으로 돌아가고 안정화 횟수를 지운다.
    this.steady = 0;
    this.modelTimes = [];
    this.intervalSeconds = this.baseInterval;
  }

  push(chunk) {
    this.spectrogram.push(chunk);
  }

  /** Whether the fast cadence is active. / 빠른 간격이 켜져 있는지 */
  get accelerated() {
    return this.intervalSeconds < this.baseInterval;
  }

  get due() {
    const end = this.spectrogram.endSample;
    return (
      end - this.lastRun >= this.intervalSeconds * SAMPLE_RATE &&
      end - this.startSample >= this.options.minSeconds * SAMPLE_RATE
    );
  }

  /**
   * Makes one estimate from the audio received so far.
   * 지금까지 들어온 소리로 한 번 추정한다.
   */
  async analyze() {
    const end = this.spectrogram.endSample;
    this.lastRun = end;
    const now = end / SAMPLE_RATE;
    const rms = this.spectrogram.rms(3);
    if (rms < SILENCE_RMS) {
      // Silence ends the run, so the cadence returns to the regular interval.
      // 조용해지면 한 구간이 끝난 것이므로 기본 간격으로 돌아간다.
      this.steady = 0;
      this.modelTimes = [];
      this.intervalSeconds = this.baseInterval;
      return { now, silent: true, estimate: null, modelMs: 0, rms, intervalSeconds: this.intervalSeconds, accelerated: false };
    }

    const gain = Math.min(200, Math.max(0.2, TARGET_RMS / this.spectrogram.rms(this.options.windowSeconds)));
    const input = this.spectrogram.modelInput(gain, BORDER);
    const started = performance.now();
    const { beat, downbeat } = await this.runModel(input.data, input.frames);
    const modelMs = performance.now() - started;

    const est = estimateBeat(
      beat.subarray(BORDER, beat.length - BORDER),
      downbeat.subarray(BORDER, downbeat.length - BORDER),
      (input.firstFrame * HOP) / SAMPLE_RATE,
    );
    const estimate = est && serializeEstimate(est);
    this.#adapt(estimate, modelMs);
    return { now, silent: false, estimate, modelMs, rms, intervalSeconds: this.intervalSeconds, accelerated: this.accelerated };
  }

  /**
   * Chooses the next interval from the steady run count and the recent model run times.
   * 안정화 횟수와 최근 모델 실행 시간으로 다음 간격을 고른다.
   */
  #adapt(estimate, modelMs) {
    const { adaptive, fastIntervalSeconds, steadyRuns, steadyConfidence, fastModelMs, modelTimeWindow } = this.options;
    // A normal inference has an estimate the clock can use.
    // 정상 추론은 시계가 쓸 수 있는 추정값이 나온 경우다.
    if (estimate && estimate.confidence >= steadyConfidence) this.steady = Math.min(this.steady + 1, steadyRuns);
    else this.steady = 0;
    this.modelTimes.push(modelMs);
    if (this.modelTimes.length > modelTimeWindow) this.modelTimes.shift();
    if (!adaptive) return;
    const fast = this.steady >= steadyRuns && median(this.modelTimes) <= fastModelMs;
    this.intervalSeconds = fast ? Math.min(this.baseInterval, fastIntervalSeconds) : this.baseInterval;
  }
}
