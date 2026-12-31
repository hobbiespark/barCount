import { FORMS, locate } from "./form.js";

const HISTORY_BARS = 48;
const MIN_PAIRS = 4;
const CANDIDATES = [8, 12];
const MIN_CONFIDENCE = 0.65;
const MIN_MARGIN = 0.10;
const MANUAL_HOLD_BARS = 32;
const BLUES_TONIC = [0, 2, 3, 6, 10];
const BLUES_SUBDOMINANT = [4, 5];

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

function repeatScore(bars, lag, span = 24) {
  const first = Math.max(lag, bars.length - span);
  let score = 0;
  for (let i = first; i < bars.length; i++) score += similarity(bars[i], bars[i - lag]);
  return score / (bars.length - first);
}

function blockSimilarity(bars, start, left, right) {
  let score = 0;
  for (let bar = 0; bar < 8; bar++) score += similarity(bars[start + left + bar], bars[start + right + bar]);
  return score / 8;
}

function findAaba(bars) {
  let best = null;
  for (let start = bars.length - 32; start >= 0; start--) {
    const same = [blockSimilarity(bars, start, 0, 8), blockSimilarity(bars, start, 0, 24),
      blockSimilarity(bars, start, 8, 24)];
    const bridge = (blockSimilarity(bars, start, 0, 16) + blockSimilarity(bars, start, 8, 16)
      + blockSimilarity(bars, start, 24, 16)) / 3;
    const meanA = (same[0] + same[1] + same[2]) / 3;
    const contrast = meanA - bridge;
    const margin = contrast / Math.max(0.06, 1 - bridge);
    if (Math.min(...same) < 0.80 || Math.min(...same) - bridge < 0.015 || contrast < 0.025 || margin < 0.35) continue;
    if (!best || contrast > best.score) {
      best = { pattern: "aaba", phase: modulo(bars[start].index, 32), length: 32, score: contrast,
        confidence: 0.7 * meanA + 0.3 * Math.min(1, margin) };
    }
  }
  return best;
}

function groupSimilarity(bars, start, left, right) {
  let score = 0;
  for (const a of left) {
    for (const b of right) score += similarity(bars[start + a], bars[start + b]);
  }
  return score / (left.length * right.length);
}

function harmonicMatch(bars, start, group, anchor, shift) {
  const base = bars[start + anchor];
  const reference = base.pitch ?? base.chroma;
  const shifted = reference.map((_, note) => reference[modulo(note - shift, reference.length)]);
  return group.reduce((score, bar) => {
    const feature = bars[start + bar];
    return score + similarity({ chroma: feature.pitch ?? feature.chroma, energy: feature.energy },
      { chroma: shifted, energy: feature.energy });
  }, 0) / group.length;
}

function findBlues(bars) {
  if (bars.length < 24) return null;
  const repeat = repeatScore(bars, 12);
  if (repeat < 0.85 || repeat - Math.max(repeatScore(bars, 4), repeatScore(bars, 8)) < 0.01) return null;
  let best = null;
  // Compare each possible chorus start over the last two full cycles.
  for (let start = bars.length - 24; start > bars.length - 36 && start >= 0; start--) {
    let score = 0;
    let matched = true;
    for (const cycle of [start, start + 12]) {
      const home = groupSimilarity(bars, cycle, BLUES_TONIC, BLUES_TONIC);
      const middle = groupSimilarity(bars, cycle, BLUES_SUBDOMINANT, BLUES_SUBDOMINANT);
      const move = harmonicMatch(bars, cycle, BLUES_SUBDOMINANT, 0, 5)
        - harmonicMatch(bars, cycle, BLUES_SUBDOMINANT, 0, 0);
      const turnaround = [8, 9, 11].some(bar => harmonicMatch(bars, cycle, [bar], 0, 7)
        - harmonicMatch(bars, cycle, [bar], 0, 0) >= 0.015);
      if (home < 0.83 || middle < 0.86 || move < 0.015 || !turnaround) {
        matched = false;
        break;
      }
      score += (home - 0.83) + (middle - 0.86) + move;
    }
    if (matched && (!best || score > best.score)) {
      best = { pattern: "blues12", phase: modulo(bars[start].index, 12), length: 12, score,
        confidence: 0.72 * repeat + 0.28 * Math.min(1, score / 0.7) };
    }
  }
  return best;
}

function songProposal(pattern, atBar) {
  const boundary = atBar - modulo(atBar - pattern.phase, pattern.length);
  const relative = atBar - boundary;
  const section = pattern.pattern === "aaba" ? locate(FORMS.aaba, relative).name : Math.floor(relative / 4) + 1;
  return { status: "proposal", pattern: pattern.pattern, phraseBars: pattern.length,
    section, confidence: pattern.confidence, atBar, boundary };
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
    this.previousSong = null;
    this.confirmedSong = null;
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

    // The original 32-bar window ages out before another complete chorus is available.
    // Hold its phase only while the recent bars repeat the corresponding bars of that chorus.
    const recurringAaba = this.confirmedSong?.pattern === "aaba" && this.bars.length > 32
      && repeatScore(this.bars, 32, 4) >= 0.86;
    const song = recurringAaba ? this.confirmedSong : (findAaba(this.bars) ?? findBlues(this.bars));
    const songReady = song && this.previousSong?.pattern === song.pattern && this.previousSong.phase === song.phase;
    this.previousSong = song;
    if (songReady && song.confidence >= MIN_CONFIDENCE) {
      this.confirmedSong = song;
      return songProposal(song, bar.index + 1);
    }
    if (!song) this.confirmedSong = null;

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
