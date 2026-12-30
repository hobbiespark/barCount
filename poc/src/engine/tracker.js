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
};

// Number of frames the original inference code discards at each end.
// 원본 추론 코드가 양 끝에서 버리는 프레임 수
const BORDER = 6;
const TARGET_RMS = 0.1;
// About -62 dBFS.
// 약 -62 dBFS
const SILENCE_RMS = 0.0008;

export class Tracker {
  constructor(melWeights, runModel, options = {}) {
    this.options = { ...DEFAULTS, ...options };
    this.runModel = runModel;
    const frames = Math.round((this.options.windowSeconds * SAMPLE_RATE) / HOP);
    this.spectrogram = new RollingSpectrogram(new MelBank(melWeights), frames);
    this.reset(0);
  }

  reset(startSample) {
    this.spectrogram.reset(startSample);
    this.startSample = startSample;
    this.lastRun = startSample;
  }

  push(chunk) {
    this.spectrogram.push(chunk);
  }

  get due() {
    const end = this.spectrogram.endSample;
    return (
      end - this.lastRun >= this.options.intervalSeconds * SAMPLE_RATE &&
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
    if (this.spectrogram.rms(3) < SILENCE_RMS) return { now, silent: true, estimate: null, modelMs: 0 };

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
    return { now, silent: false, estimate: est && serializeEstimate(est), modelMs };
  }
}
