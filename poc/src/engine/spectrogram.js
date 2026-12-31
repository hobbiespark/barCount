// Direct port of the Beat This! preprocessing (LogMelSpect).
// 22,050 Hz, FFT 1024, hop 441 (50 frames per second), 128 mel bands, magnitude spectrum divided by sqrt(1024).
// The log must be taken after multiplying by the input gain, so this file only goes as far as linear mel values.
// Beat This!의 전처리(LogMelSpect)를 그대로 옮긴 것.
// 22,050 Hz, FFT 1024, 홉 441(초당 50프레임), 멜 128개, 크기 스펙트럼을 sqrt(1024)로 나눔.
// 로그는 입력 크기 보정(gain)을 곱한 뒤에 취해야 하므로 여기서는 선형 멜 값까지만 만든다.

export const SAMPLE_RATE = 22050;
export const HOP = 441;
export const FPS = SAMPLE_RATE / HOP;
export const N_MELS = 128;

const N_FFT = 1024;
const HALF = N_FFT / 2;
const N_BINS = HALF + 1;

const windowFn = new Float32Array(N_FFT);
for (let i = 0; i < N_FFT; i++) windowFn[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N_FFT);

const cosTable = new Float64Array(HALF);
const sinTable = new Float64Array(HALF);
for (let i = 0; i < HALF; i++) {
  cosTable[i] = Math.cos((2 * Math.PI * i) / N_FFT);
  sinTable[i] = Math.sin((2 * Math.PI * i) / N_FFT);
}

const bitReversed = new Uint16Array(N_FFT);
for (let i = 0, bits = Math.log2(N_FFT); i < N_FFT; i++) {
  let r = 0;
  for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
  bitReversed[i] = r;
}

function fft(re, im) {
  for (let size = 2; size <= N_FFT; size *= 2) {
    const half = size / 2;
    const step = N_FFT / size;
    for (let start = 0; start < N_FFT; start += size) {
      for (let k = 0; k < half; k++) {
        const c = cosTable[k * step];
        const s = sinTable[k * step];
        const a = start + k;
        const b = a + half;
        const tr = re[b] * c + im[b] * s;
        const ti = im[b] * c - re[b] * s;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

export class MelBank {
  /**
   * @param {Float32Array} weights [513 x 128], row-major.
   *   [513 x 128] 행 우선
   */
  constructor(weights) {
    if (weights.length !== N_BINS * N_MELS) throw new Error("The mel filter bank has the wrong size");
    // The filters are mostly zero, so store only the ranges that have values.
    // 필터는 대부분 0이라 값이 있는 구간만 저장한다.
    this.bands = [];
    for (let m = 0; m < N_MELS; m++) {
      let first = -1;
      let last = -1;
      for (let b = 0; b < N_BINS; b++) {
        if (weights[b * N_MELS + m] !== 0) {
          if (first < 0) first = b;
          last = b;
        }
      }
      const values = new Float32Array(first < 0 ? 0 : last - first + 1);
      for (let i = 0; i < values.length; i++) values[i] = weights[(first + i) * N_MELS + m];
      this.bands.push({ first: Math.max(first, 0), values });
    }
    this.re = new Float64Array(N_FFT);
    this.im = new Float64Array(N_FFT);
    this.mag = new Float64Array(N_BINS);
  }

  /**
   * Writes the linear mel values of the frame centered on samples[center] to out[offset..].
   * samples[center]를 가운데로 하는 한 프레임의 선형 멜 값을 out[offset..]에 쓴다.
   */
  frame(samples, center, out, offset) {
    const { re, im, mag } = this;
    const n = samples.length;
    for (let i = 0; i < N_FFT; i++) {
      let p = center - HALF + i;
      // Reflect padding, as in torch.stft.
      // torch.stft의 reflect 패딩
      if (p < 0) p = -p;
      else if (p >= n) p = 2 * (n - 1) - p;
      const j = bitReversed[i];
      re[j] = (samples[p] ?? 0) * windowFn[i];
      im[j] = 0;
    }
    fft(re, im);
    for (let b = 0; b < N_BINS; b++) mag[b] = Math.hypot(re[b], im[b]) / Math.sqrt(N_FFT);
    for (let m = 0; m < N_MELS; m++) {
      const { first, values } = this.bands[m];
      let sum = 0;
      for (let i = 0; i < values.length; i++) sum += mag[first + i] * values[i];
      out[offset + m] = sum;
    }
  }

  pitchProfile() {
    const profile = new Float32Array(12);
    const magnitude = this.mag;
    const binHz = SAMPLE_RATE / N_FFT;
    for (let bin = Math.ceil(150 / binHz); bin <= Math.floor(1600 / binHz); bin++) {
      const peak = magnitude[bin];
      if (peak <= magnitude[bin - 1] || peak <= magnitude[bin + 1]) continue;
      // Interpolate a spectral peak before assigning it to a semitone.
      const left = Math.log1p(magnitude[bin - 1]);
      const center = Math.log1p(peak);
      const right = Math.log1p(magnitude[bin + 1]);
      const offset = 0.5 * (left - right) / (left - 2 * center + right);
      const note = Math.round(69 + 12 * Math.log2((bin + offset) * binHz / 440));
      profile[note % 12] += peak;
    }
    return profile;
  }
}

/**
 * Appends incoming audio and keeps the mel frames of the most recent section.
 * 들어오는 소리를 이어 붙이며 최근 구간의 멜 프레임을 유지한다.
 */
export class RollingSpectrogram {
  constructor(melBank, maxFrames) {
    this.bank = melBank;
    this.maxFrames = maxFrames;
    this.capacity = (maxFrames + 8) * HOP + N_FFT;
    this.reset(0);
  }

  /**
   * @param {number} startSample Absolute number of the next incoming sample.
   *   다음에 들어올 표본의 전체 기준 번호
   */
  reset(startSample) {
    this.audio = new Float32Array(this.capacity * 2);
    // Absolute sample number of audio[0].
    // audio[0]의 전체 기준 표본 번호
    this.audioStart = startSample;
    this.audioLength = 0;
    this.nextFrame = Math.ceil(startSample / HOP);
    this.frames = []; // { index, mel }
  }

  get endSample() {
    return this.audioStart + this.audioLength;
  }

  push(chunk) {
    if (this.audioLength + chunk.length > this.audio.length) {
      const keep = Math.min(this.audioLength, this.capacity);
      this.audio.copyWithin(0, this.audioLength - keep, this.audioLength);
      this.audioStart += this.audioLength - keep;
      this.audioLength = keep;
    }
    this.audio.set(chunk, this.audioLength);
    this.audioLength += chunk.length;

    while (this.nextFrame * HOP + HALF <= this.endSample) {
      const mel = new Float32Array(N_MELS);
      const view = this.audio.subarray(0, this.audioLength);
      this.bank.frame(view, this.nextFrame * HOP - this.audioStart, mel, 0);
      const pitch = this.capturePitch ? this.bank.pitchProfile() : null;
      this.frames.push({ index: this.nextFrame, mel, pitch });
      if (this.frames.length > this.maxFrames) this.frames.shift();
      this.nextFrame++;
    }
  }

  /**
   * Loudness (RMS) of the last `seconds` seconds.
   * 최근 seconds초의 음량(RMS)
   */
  rms(seconds) {
    const count = Math.min(this.audioLength, Math.round(seconds * SAMPLE_RATE));
    if (count === 0) return 0;
    let sum = 0;
    for (let i = this.audioLength - count; i < this.audioLength; i++) sum += this.audio[i] ** 2;
    return Math.sqrt(sum / count);
  }

  /**
   * Model input. Adds `border` frames of zeros at both ends, as the original inference code does.
   * 모델 입력. 앞뒤에 border프레임의 0을 붙인다(원본 추론 코드와 같은 방식).
   */
  modelInput(gain, border) {
    const count = this.frames.length;
    const data = new Float32Array((count + 2 * border) * N_MELS);
    for (let f = 0; f < count; f++) {
      const { mel } = this.frames[f];
      const row = (f + border) * N_MELS;
      for (let m = 0; m < N_MELS; m++) data[row + m] = Math.log1p(1000 * gain * mel[m]);
    }
    return { data, frames: count + 2 * border, firstFrame: count ? this.frames[0].index : 0 };
  }
}
