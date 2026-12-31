const HISTORY_BARS = 48;
const MIN_PAIRS = 4;
const CANDIDATES = [8, 12];
const MIN_CONFIDENCE = 0.65;
const MIN_MARGIN = 0.10;
const MANUAL_HOLD_BARS = 32;

const modulo = (value, length) => ((value % length) + length) % length;

function similarity(a, b) {
  let ab = 0, aa = 0, bb = 0, energyDistance = 0;
  for (let i = 0; i < a.chroma.length; i++) {
    ab += a.chroma[i] * b.chroma[i];
    aa += a.chroma[i] ** 2;
    bb += b.chroma[i] ** 2;
  }
  if (aa === 0 || bb === 0) return 0;
  for (let i = 0; i < a.energy.length; i++) energyDistance += Math.abs(a.energy[i] - b.energy[i]);
  return 0.85 * ab / Math.sqrt(aa * bb) + 0.15 * (1 - energyDistance / 2);
}

function repeatScore(bars, lag) {
  const first = Math.max(lag, bars.length - 24);
  let score = 0;
  for (let i = first; i < bars.length; i++) score += similarity(bars[i], bars[i - lag]);
  return score / (bars.length - first);
}

function boundaryPhase(bars, phraseBars) {
  const phases = new Array(phraseBars).fill(0);
  const seen = new Array(phraseBars).fill(0);
  for (let i = 1; i < bars.length; i++) {
    const previous = bars[i - 1];
    const bar = bars[i];
    const phase = modulo(bar.index, phraseBars);
    const novelty = 1 - similarity(previous, bar);
    const brighter = Math.max(0, bar.energy[2] - previous.energy[2]);
    const bassDrop = Math.max(0, previous.energy[0] - bar.energy[0]);
    phases[phase] += 0.12 * novelty + 0.25 * bar.accent + 0.4 * brighter + 0.23 * bassDrop;
    seen[phase]++;
  }
  let best = 0;
  for (let phase = 2; phase < phraseBars; phase += 2) {
    if (phases[phase] / (seen[phase] || 1) > phases[best] / (seen[best] || 1)) best = phase;
  }
  return best;
}

export class PhraseEstimator {
  constructor() {
    this.reset();
  }

  reset(hold = 0) {
    this.bars = [];
    this.previous = null;
    this.hold = hold;
  }

  manualCorrection() {
    this.reset(MANUAL_HOLD_BARS);
  }

  add(bar, reliableDownbeat = true) {
    const last = this.bars.at(-1);
    if (last && bar.index !== last.index + 1) this.reset(this.hold);
    this.bars.push(bar);
    if (this.bars.length > HISTORY_BARS) this.bars.shift();
    if (this.hold > 0) {
      this.hold--;
      return { status: "manual" };
    }
    if (this.bars.length < CANDIDATES.at(-1) + MIN_PAIRS) return { status: "collecting" };
    if (!reliableDownbeat) return { status: "weak" };

    const scores = CANDIDATES.map(length => repeatScore(this.bars, length));
    const best = scores[0] >= scores[1] ? 0 : 1;
    const competing = scores[1 - best];
    // Compare improvement over the competing lag's distance from an exact repeat.
    // Cosine scores are close together when both bars share a similar timbre.
    const margin = (scores[best] - competing) / Math.max(0.05, 1 - competing);
    const confidence = 0.65 * scores[best] + 0.35 * Math.min(1, margin / 0.22);
    if (!(scores[best] >= 0.75 && margin >= MIN_MARGIN && confidence >= MIN_CONFIDENCE)) {
      this.previous = null;
      return { status: "weak" };
    }

    const phraseBars = CANDIDATES[best];
    const phase = boundaryPhase(this.bars, phraseBars);
    const ready = this.previous?.phraseBars === phraseBars && this.previous.phase === phase;
    this.previous = { phraseBars, phase };
    if (!ready) return { status: "collecting" };

    const atBar = bar.index + 1;
    const boundary = atBar - modulo(atBar - phase, phraseBars);
    return { status: "proposal", phraseBars, confidence, atBar, boundary };
  }
}
