import { FPS, SAMPLE_RATE } from "./spectrogram.js";

const ENERGY_BANDS = 3;
const CHROMA_BINS = 12;
const PITCH = ENERGY_BANDS + CHROMA_BINS;
const FLUX = PITCH + CHROMA_BINS;
const BEATS_PER_BAR = 4;

export class FormFrameFeatures {
  constructor(melBank) {
    // Use the peak of each mel filter as its approximate centre frequency.
    this.bins = melBank.bands.map(({ first, values }) => {
      let peak = 0;
      for (let i = 1; i < values.length; i++) {
        if (values[i] > values[peak]) peak = i;
      }
      const hz = (first + peak) * SAMPLE_RATE / 1024;
      const midi = Math.round(69 + 12 * Math.log2(hz / 440));
      return {
        band: hz < 250 ? 0 : hz < 2000 ? 1 : 2,
        chroma: hz >= 55 && hz < 2000 ? ENERGY_BANDS + (midi + 120) % CHROMA_BINS : -1,
      };
    });
    this.reset();
  }

  reset(lastFrame = -1) {
    this.lastFrame = lastFrame;
    this.previous = null;
  }

  read(frames, lastIndex = Infinity) {
    const output = [];
    for (const { index, mel, pitch } of frames) {
      if (index <= this.lastFrame) continue;
      if (index > lastIndex) break;
      const values = new Array(FLUX + 1).fill(0);
      const previous = index === this.lastFrame + 1 ? this.previous : null;
      const spectrum = new Float32Array(this.bins.length);
      for (let i = 0; i < this.bins.length; i++) {
        const { band, chroma } = this.bins[i];
        const magnitude = mel[i];
        values[band] += magnitude;
        if (chroma >= 0) values[chroma] += magnitude;
        spectrum[i] = Math.log1p(1000 * magnitude);
        if (previous) values[FLUX] += Math.max(0, spectrum[i] - previous[i]);
      }
      for (let note = 0; note < CHROMA_BINS; note++) values[PITCH + note] = pitch?.[note] ?? values[ENERGY_BANDS + note];
      this.previous = spectrum;
      this.lastFrame = index;
      output.push({ index, values });
    }
    return output;
  }
}

export class FormBarFeatures {
  constructor() {
    this.reset();
  }

  reset() {
    this.current = null;
    this.lastFrame = null;
  }

  push(frames, firstBarTime, beatPeriod) {
    const finished = [];
    for (const { index: frame, values } of frames) {
      if (this.lastFrame != null && frame !== this.lastFrame + 1) this.current = null;
      this.lastFrame = frame;
      const beatPosition = (frame / FPS - firstBarTime) / beatPeriod;
      const index = Math.floor(beatPosition / BEATS_PER_BAR);
      if (this.current && index < this.current.index) continue;
      const beat = Math.max(0, Math.min(3, Math.floor(beatPosition - index * BEATS_PER_BAR)));
      if (this.current?.index !== index) {
        const previous = this.current;
        if (previous?.complete && previous.index === index - 1 && previous.beats.every(count => count > 0)) {
          const total = previous.sums.slice(0, ENERGY_BANDS).reduce((sum, value) => sum + value, 0);
          const flux = previous.flux.map((value, i) => value / previous.beats[i]);
          finished.push({
            index: previous.index,
            energy: total > 0 ? previous.sums.slice(0, ENERGY_BANDS).map(value => value / total) : [0, 0, 0],
            chroma: previous.sums.slice(ENERGY_BANDS, PITCH),
            pitch: previous.sums.slice(PITCH),
            accent: flux[0] / (flux.reduce((sum, value) => sum + value, 0) || 1),
          });
        }
        this.current = {
          index, complete: beatPosition - index * BEATS_PER_BAR <= 2 / (FPS * beatPeriod),
          sums: new Array(FLUX).fill(0), beats: [0, 0, 0, 0], flux: [0, 0, 0, 0],
        };
      }
      this.current.beats[beat]++;
      this.current.flux[beat] += values[FLUX];
      for (let i = 0; i < FLUX; i++) this.current.sums[i] += values[i];
    }
    return finished;
  }
}
