import { FORMS, locate } from "./form.js";
import { BoundaryTracker, transitionEvidence } from "./boundary.js";
import { labelSection, sectionFeatures } from "./section-label.js";
import { DEFAULT_LISTEN_MODE, pickListenMode } from "./listen-mode.js";

const PRESET_HISTORY_BARS = 48;
const LEARNED_LENGTHS = [12, 16, 20, 24, 28, 32, 36, 40, 44, 48];
const HISTORY_BARS = 2 * LEARNED_LENGTHS.at(-1) + 1;
const LEARNED_REPEAT = 0.90;
const LEARNED_SAME_SECTION = 0.82;
const LEARNED_DIFFERENT_SECTION = 0.72;
const CANDIDATES = [8, 12];
const AABA_BARS = 32;
const MANUAL_HOLD_BARS = 32;
const BLUES_TONIC = [0, 2, 3, 6, 10];
const BLUES_SUBDOMINANT = [4, 5];
const MIN_HINT_CLOSENESS = 0.5;
const HINT_ROUND = 100;

/**
 * Thresholds for the two sound source modes. Studio is the original set and must not change.
 * live raises the harmonic share of bar similarity (chroma; the blues check also uses pitch)
 * and lowers energy/timbre, relaxes the repeat and AABA/blues gates, and shortens the manual
 * correction hold from one 32-bar chorus to 16 bars (two 8-bar phrases) because live sets
 * change and the user corrects more often. Suggestions never switch the form by themselves
 * in either mode.
 * 두 소리 환경의 문턱. 음원은 기존 값 그대로다. 라이브는 마디 유사도의 화성(크로마, 블루스 검사는 피치도 씀)
 * 비중을 높이고 에너지·음색 비중을 낮추며 반복·AABA·블루스 문턱을 완화한다. 수동 보정 뒤 보류는
 * 한 코러스(32마디) 대신 16마디(8마디 프레이즈 둘)로 줄인다. 라이브는 곡이 바뀌고 사용자가 자주 보정하기 때문이다.
 * 어느 모드에서도 제안만 표시하고 자동으로 구조를 바꾸지 않는다.
 */
export const PROFILES = {
  studio: {
    name: "studio",
    harmony: 0.85,
    energy: 0.15,
    minPairs: 4,
    holdBars: MANUAL_HOLD_BARS,
    stableBars: 0,
    songMinConfidence: 0.65,
    aaba: { minSame: 0.80, minGap: 0.015, minContrast: 0.025, minMargin: 0.35, recurringRepeat: 0.86 },
    blues: { minBars: 24, repeat: 0.85, repeatGap: 0.01, home: 0.83, middle: 0.86, move: 0.015, turnaround: 0.015 },
    repeat: { minScore: 0.75, minMargin: 0.10, minConfidence: 0.65 },
  },
  live: {
    name: "live",
    harmony: 0.95,
    energy: 0.05,
    minPairs: 4,
    holdBars: 16,
    stableBars: 8,
    songMinConfidence: 0.58,
    aaba: { minSame: 0.72, minGap: 0.010, minContrast: 0.018, minMargin: 0.25, recurringRepeat: 0.80 },
    blues: { minBars: 24, repeat: 0.78, repeatGap: 0.006, home: 0.76, middle: 0.80, move: 0.010, turnaround: 0.010 },
    repeat: { minScore: 0.68, minMargin: 0.07, minConfidence: 0.55 },
  },
};
const STUDIO = PROFILES[DEFAULT_LISTEN_MODE];

const modulo = (value, length) => ((value % length) + length) % length;

function similarity(a, b, p = STUDIO) {
  let ab = 0, aa = 0, bb = 0, energyDistance = 0;
  for (let i = 0; i < a.chroma.length; i++) {
    ab += a.chroma[i] * b.chroma[i];
    aa += a.chroma[i] ** 2;
    bb += b.chroma[i] ** 2;
  }
  if (aa === 0 || bb === 0) return 0;
  for (let i = 0; i < a.energy.length; i++) energyDistance += Math.abs(a.energy[i] - b.energy[i]);
  // The harmonic (chroma) share and the energy/timbre share come from the mode profile.
  // Studio keeps 0.85 / 0.15 exactly; live uses 0.95 / 0.05 so drum fills, solo ad-libs and audience noise matter less.
  // 화성(크로마) 비중과 에너지·음색 비중은 모드 프로필에서 온다.
  // 음원은 0.85 / 0.15 그대로, 라이브는 0.95 / 0.05로 드럼 필·솔로 애드리브·관객 소리의 영향이 작아진다.
  return p.harmony * ab / Math.sqrt(aa * bb) + p.energy * (1 - energyDistance / 2);
}

/**
 * Bar similarity for the chosen mode, exported so tests can compare the weights directly.
 * 고른 모드의 마디 유사도. 시험에서 가중치를 직접 비교할 수 있도록 내보낸다.
 */
export function barSimilarity(a, b, mode = DEFAULT_LISTEN_MODE) {
  return similarity(a, b, PROFILES[pickListenMode(mode)]);
}

function repeatScore(bars, lag, span = 24, p = STUDIO) {
  const first = Math.max(lag, bars.length - span);
  let score = 0;
  for (let i = first; i < bars.length; i++) score += similarity(bars[i], bars[i - lag], p);
  return score / (bars.length - first);
}

function blockSimilarity(bars, start, left, right, p = STUDIO, length = 8) {
  let score = 0;
  for (let bar = 0; bar < length; bar++) score += similarity(bars[start + left + bar], bars[start + right + bar], p);
  return score / length;
}

function aabaCandidate(bars, start, p = STUDIO) {
  const same = [blockSimilarity(bars, start, 0, 8, p), blockSimilarity(bars, start, 0, 24, p),
    blockSimilarity(bars, start, 8, 24, p)];
  const bridge = (blockSimilarity(bars, start, 0, 16, p) + blockSimilarity(bars, start, 8, 16, p)
    + blockSimilarity(bars, start, 24, 16, p)) / 3;
  const meanA = (same[0] + same[1] + same[2]) / 3;
  const contrast = meanA - bridge;
  const margin = contrast / Math.max(0.06, 1 - bridge);
  const minSame = Math.min(...same);
  // How far the candidate is from the gate (1 means every gate is met). Used only for bestHint.
  // 후보가 문턱에 얼마나 가까운지(1이면 모든 문턱 충족). bestHint에만 쓴다.
  const closeness = Math.min(minSame / p.aaba.minSame, (minSame - bridge) / p.aaba.minGap,
    contrast / p.aaba.minContrast, margin / p.aaba.minMargin);
  return { minSame, gap: minSame - bridge, contrast, margin, meanA, bridge, closeness,
    confidence: 0.7 * meanA + 0.3 * Math.min(1, margin) };
}

function findAaba(bars, p = STUDIO) {
  let best = null;
  for (let start = bars.length - AABA_BARS; start >= 0; start--) {
    const { minSame, gap, contrast, margin, confidence } = aabaCandidate(bars, start, p);
    if (minSame < p.aaba.minSame || gap < p.aaba.minGap || contrast < p.aaba.minContrast || margin < p.aaba.minMargin) continue;
    if (!best || contrast > best.score) {
      best = { pattern: "aaba", phase: modulo(bars[start].index, AABA_BARS), length: AABA_BARS, score: contrast, confidence };
    }
  }
  return best;
}

function groupSimilarity(bars, start, left, right, p = STUDIO) {
  let score = 0;
  for (const a of left) {
    for (const b of right) score += similarity(bars[start + a], bars[start + b], p);
  }
  return score / (left.length * right.length);
}

function harmonicMatch(bars, start, group, anchor, shift, p = STUDIO) {
  const base = bars[start + anchor];
  const reference = base.pitch ?? base.chroma;
  const shifted = reference.map((_, note) => reference[modulo(note - shift, reference.length)]);
  return group.reduce((score, bar) => {
    const feature = bars[start + bar];
    return score + similarity({ chroma: feature.pitch ?? feature.chroma, energy: feature.energy },
      { chroma: shifted, energy: feature.energy }, p);
  }, 0) / group.length;
}

function findBlues(bars, p = STUDIO) {
  if (bars.length < p.blues.minBars) return null;
  const repeat = repeatScore(bars, 12, 24, p);
  if (repeat < p.blues.repeat || repeat - Math.max(repeatScore(bars, 4, 24, p), repeatScore(bars, 8, 24, p)) < p.blues.repeatGap) return null;
  let best = null;
  // Compare each possible chorus start over the last two full cycles.
  for (let start = bars.length - 24; start > bars.length - 36 && start >= 0; start--) {
    let score = 0;
    let matched = true;
    for (const cycle of [start, start + 12]) {
      const home = groupSimilarity(bars, cycle, BLUES_TONIC, BLUES_TONIC, p);
      const middle = groupSimilarity(bars, cycle, BLUES_SUBDOMINANT, BLUES_SUBDOMINANT, p);
      const move = harmonicMatch(bars, cycle, BLUES_SUBDOMINANT, 0, 5, p)
        - harmonicMatch(bars, cycle, BLUES_SUBDOMINANT, 0, 0, p);
      const turnaround = [8, 9, 11].some(bar => harmonicMatch(bars, cycle, [bar], 0, 7, p)
        - harmonicMatch(bars, cycle, [bar], 0, 0, p) >= p.blues.turnaround);
      if (home < p.blues.home || middle < p.blues.middle || move < p.blues.move || !turnaround) {
        matched = false;
        break;
      }
      score += (home - p.blues.home) + (middle - p.blues.middle) + move;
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
  if (pattern.form) {
    return { status: "proposal", pattern: pattern.pattern, phraseBars: pattern.length,
      form: pattern.form, section: locate(pattern.form, relative).name,
      confidence: pattern.confidence, atBar, boundary };
  }
  const section = pattern.pattern === "aaba" ? locate(FORMS.aaba, relative).name : Math.floor(relative / 4) + 1;
  return { status: "proposal", pattern: pattern.pattern, phraseBars: pattern.length,
    section, confidence: pattern.confidence, atBar, boundary };
}

// Infer a repeated chorus from two complete cycles. Section letters describe observed similarity.
// 두 번 들린 코러스를 비교하고, 실제로 닮은 구간에만 같은 문자를 붙인다.
function findLearnedForm(bars, p, previous) {
  const lengths = LEARNED_LENGTHS.filter(length => bars.length >= 2 * length + 1);
  if (lengths.length === 0) return null;
  const shorterRepeat = Math.max(repeatScore(bars, 4, 24, p), repeatScore(bars, 8, 24, p));
  const candidates = lengths.map(length => ({ length, score: repeatScore(bars, length, length, p) }));
  const best = Math.max(...candidates.map(candidate => candidate.score));
  const candidate = candidates.find(({ score }) => score >= LEARNED_REPEAT && score >= best - 0.025
    && score - shorterRepeat >= 0.045);
  if (!candidate) return null;
  const { length, score } = candidate;

  // Count a strong transition at the same bar in both cycles as a possible start.
  // 두 코러스의 같은 위치에서 전환이 뚜렷한 지점을 시작 후보로 삼는다.
  const transitions = new Array(length).fill(-Infinity);
  const transition = (index) => 1 - similarity(bars[index - 1], bars[index], p) + bars[index].accent;
  for (let index = bars.length - length; index < bars.length; index++) {
    transitions[modulo(bars[index].index, length)] = Math.min(transition(index), transition(index - length));
  }
  const strongest = Math.max(...transitions);
  const keepPhase = previous?.pattern === "learned" && previous.length === length
    && transitions[previous.phase] >= strongest - 0.05;
  const phase = keepPhase ? previous.phase : transitions.indexOf(strongest);
  const latestCycle = bars.length - length;
  const cycle = latestCycle - modulo(bars[latestCycle].index - phase, length);
  const fine = learnedSections(bars, cycle, length, 4, p);
  const coarse = length % 8 === 0 ? learnedSections(bars, cycle, length, 8, p) : null;
  const sections = fine?.some(section => section.bars > 4) ? fine : (coarse ?? fine);
  if (!sections) return null;
  return { pattern: "learned", phase, length, signature: sections.map(section => section.name + section.bars).join(""),
    confidence: score, form: { sections, unit: "chorus" } };
}

function learnedSections(bars, cycle, length, sectionBars, p) {
  const groups = [];
  const sections = [];
  for (let offset = 0; offset < length; offset += sectionBars) {
    const scores = groups.map(members => members.map(member => blockSimilarity(bars, cycle, member, offset, p, sectionBars)));
    const group = scores.findIndex(matches => matches.every(score => score >= LEARNED_SAME_SECTION));
    if (scores.some((matches, index) => index !== group && matches.some(score => score > LEARNED_DIFFERENT_SECTION))) return null;
    const index = group === -1 ? groups.length : group;
    if (group === -1) groups.push([]);
    groups[index].push(offset);
    const name = String.fromCharCode(65 + index);
    const previous = sections.at(-1);
    if (previous?.name === name) previous.bars += sectionBars;
    else sections.push({ name, bars: sectionBars });
  }
  return groups.length >= 2 ? sections : null;
}

function boundaryPhase(bars, phraseBars, p = STUDIO) {
  const phases = new Array(phraseBars).fill(0);
  const seen = new Array(phraseBars).fill(0);
  for (let i = 1; i < bars.length; i++) {
    const previous = bars[i - 1];
    const bar = bars[i];
    const phase = modulo(bar.index, phraseBars);
    const novelty = 1 - similarity(previous, bar, p);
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

/**
 * The single closest below-threshold candidate once a full 32-bar chorus has been collected.
 * It is only a hint shown as "unconfirmed"; the score is the closest gate ratio in 0..1, not a probability.
 * 한 코러스(32마디)가 모였는데 문턱에 못 미칠 때 가장 가까운 후보 하나.
 * "후보 미확정"으로만 보여 주는 힌트이며, 점수는 문턱 대비 가장 낮은 비율(0~1)이지 확률이 아니다.
 */
function closestHint(bars, p) {
  let top = null;
  const consider = (candidate) => {
    if (candidate.closeness < MIN_HINT_CLOSENESS || candidate.closeness >= 1) return;
    if (!top || candidate.closeness > top.closeness) top = candidate;
  };
  if (bars.length >= AABA_BARS) {
    for (let start = bars.length - AABA_BARS; start >= 0; start--) {
      const c = aabaCandidate(bars, start, p);
      consider({ kind: "song", pattern: "aaba", bars: AABA_BARS, closeness: c.closeness });
    }
  }
  const scores = CANDIDATES.map(length => repeatScore(bars, length, 24, p));
  const best = scores[0] >= scores[1] ? 0 : 1;
  const competing = scores[1 - best];
  const margin = (scores[best] - competing) / Math.max(0.05, 1 - competing);
  const confidence = 0.65 * scores[best] + 0.35 * Math.min(1, margin / 0.22);
  const closeness = Math.min(scores[best] / p.repeat.minScore, margin / p.repeat.minMargin,
    confidence / p.repeat.minConfidence);
  consider({ kind: "phrase", phraseBars: CANDIDATES[best], bars: CANDIDATES[best], closeness });
  if (!top) return null;
  const score = Math.round(Math.min(1, Math.max(0, top.closeness)) * HINT_ROUND) / HINT_ROUND;
  return top.kind === "song"
    ? { kind: "song", pattern: top.pattern, bars: top.bars, score }
    : { kind: "phrase", phraseBars: top.phraseBars, bars: top.bars, score };
}

export class PhraseEstimator {
  constructor(options = {}) {
    this.mode = pickListenMode(typeof options === "string" ? options : options.mode);
    this.reset();
  }

  get profile() {
    return PROFILES[this.mode];
  }

  get minHistory() {
    return CANDIDATES.at(-1) + this.profile.minPairs;
  }

  /**
   * Bars needed for the next milestone: 16 for the minimum history (a 12-bar candidate plus its
   * repeat pairs), then 32 for one full AABA chorus.
   * 다음 기준까지 필요한 마디: 최소 이력 16(12마디 후보와 반복 확인), 그 뒤 한 AABA 코러스 32.
   */
  get targetBars() {
    return this.bars.length < this.minHistory ? this.minHistory : AABA_BARS;
  }

  reset(hold = 0) {
    this.bars = [];
    this.previous = null;
    this.previousSong = null;
    this.confirmedSong = null;
    this.hold = hold;
    this.boundaryTracker = new BoundaryTracker();
    this.sectionBars = [];
    this.completedSections = [];
    this.lastStable = null;
    this.heldMisses = 0;
  }

  /**
   * Clears the bar window but, in live mode, keeps the last stable suggestion on screen while the
   * clock settles again or restarts after a tempo change. Studio clears everything as before.
   * 마디 창을 비우되 라이브에서는 시계가 다시 안정되거나 템포가 바뀐 뒤에도 직전 안정 제안을 화면에 남긴다.
   * 음원 모드는 기존처럼 모두 비운다.
   */
  softReset(hold = this.hold) {
    const keep = this.profile.stableBars > 0 ? this.lastStable : null;
    this.reset(hold);
    if (keep) this.lastStable = keep;
  }

  /**
   * Switches the sound source mode. Collected bars stay; hysteresis is dropped so the new
   * thresholds apply from the next bar. Returns true when the mode changed.
   * 소리 환경을 바꾼다. 모은 마디는 남기고 이력 상태만 지워 다음 마디부터 새 문턱을 적용한다.
   */
  setMode(mode) {
    const next = pickListenMode(mode);
    if (next === this.mode) return false;
    this.mode = next;
    this.previous = null;
    this.previousSong = null;
    this.confirmedSong = null;
    this.lastStable = null;
    this.heldMisses = 0;
    return true;
  }

  manualCorrection() {
    // Studio: one chorus (32 bars). Live: 16 bars, two 8-bar phrases (see PROFILES).
    // 음원: 한 코러스(32마디). 라이브: 8마디 프레이즈 둘(16마디).
    this.reset(this.profile.holdBars);
  }

  progress() {
    return { barsCollected: this.bars.length, targetBars: this.targetBars, holdRemaining: this.hold };
  }

  /**
   * Current progress without adding a bar. Used right after a reset so the screen already has numbers.
   * 마디를 더하지 않은 현재 진행 정보. 초기화 직후 화면에 숫자를 바로 보여 줄 때 쓴다.
   */
  snapshot() {
    if (this.profile.stableBars > 0 && this.lastStable) return { ...this.lastStable, held: true, ...this.progress(), sectionBoundary: this.boundaryTracker.snapshot(), sectionLabel: this.currentSectionLabel() };
    return this.plain({ status: this.hold > 0 ? "manual" : "collecting" });
  }

  plain(result) {
    // Boundary accumulation rides along on every result, including manual hold,
    // so the screen can show an approaching transition before any form change.
    // 경계 축적은 수동 보류 중에도 모든 결과에 실려, 구조가 바뀌기 전에
    // 화면이 전환 임박을 보여 줄 수 있게 한다.
    return { ...result, ...this.progress(), sectionBoundary: this.boundaryTracker.snapshot(), sectionLabel: this.currentSectionLabel() };
  }

  remember(proposal) {
    if (this.profile.stableBars > 0) {
      this.lastStable = { ...proposal };
      this.heldMisses = 0;
    }
    return this.plain(proposal);
  }

  /**
   * A non-proposal result. In live mode, the last stable suggestion is held for a few bars instead of
   * flickering to weak or collecting; after that it expires. The form itself never changes here.
   * 제안이 아닌 결과. 라이브에서는 약함·수집 중으로 깜빡이지 않도록 직전 안정 제안을 몇 마디 유지한 뒤 만료한다.
   * 구조 자체는 여기서 바뀌지 않는다.
   */
  unsettled(base) {
    const p = this.profile;
    if (p.stableBars > 0 && this.lastStable) {
      if (this.heldMisses < p.stableBars) {
        this.heldMisses++;
        return { ...this.lastStable, held: true, ...this.progress(), sectionBoundary: this.boundaryTracker.snapshot(), sectionLabel: this.currentSectionLabel() };
      }
      this.lastStable = null;
      this.heldMisses = 0;
    }
    const result = this.plain(base);
    if (this.bars.length >= AABA_BARS) {
      const bestHint = closestHint(this.bars.slice(-PRESET_HISTORY_BARS), p);
      if (bestHint) result.bestHint = bestHint;
    }
    return result;
  }

  /**
   * Repeat similarity of the current section against earlier sections:
   * aligned bar similarity over the shared length, best match wins.
   * 현재 섹션과 이전 섹션들의 반복 유사도: 겹치는 길이만큼 마디를 맞춰
   * 비교하고 가장 닮은 값을 쓴다.
   */
  sectionRepeat(bars) {
    let best = 0;
    for (const section of this.completedSections) {
      const shared = Math.min(bars.length, section.bars.length);
      if (shared < 4) continue;
      let score = 0;
      for (let i = 0; i < shared; i++) score += similarity(bars[i], section.bars[i], this.profile);
      best = Math.max(best, score / shared);
    }
    return best;
  }

  /**
   * Current section label from the bars collected since the last boundary.
   * sectionIndex is the number of completed sections in this listening session,
   * not the song's bar number: listening can start mid-song, so section-label
   * treats a first section as only weak evidence for intro (see section-label.js).
   * 마지막 경계 뒤 모은 마디로 현재 섹션 라벨을 낸다. sectionIndex는 이 듣기
   * 세션에서 완료한 구간 수이지 곡의 마디 번호가 아니다. 듣기는 곡 중간에서
   * 시작될 수 있으므로 첫 구간은 인트로의 약한 근거로만 쓰인다.
   */
  currentSectionLabel() {
    if (!this.sectionBars.length) return null;
    const result = labelSection(sectionFeatures(this.sectionBars), {
      sectionIndex: this.completedSections.length,
      repeat: this.sectionRepeat(this.sectionBars),
      seenChorus: this.completedSections.some((section) => section.label === "chorus"),
      previousLabel: this.completedSections.at(-1)?.label ?? null,
    });
    return { ...result, barsInSection: this.sectionBars.length,
      sectionIndex: this.completedSections.length };
  }

  add(bar, reliableDownbeat = true) {
    const p = this.profile;
    const last = this.bars.at(-1);
    if (last && bar.index !== last.index + 1) this.reset(this.hold);
    this.bars.push(bar);
    if (this.bars.length > HISTORY_BARS) this.bars.shift();
    // Accumulate section-boundary evidence from the move into this bar, even
    // during manual hold: hold pauses form proposals, not listening.
    // 이 마디로 들어오는 전환 증거를 수동 보류 중에도 축적한다.
    // 보류는 구조 제안만 멈추고 듣는 것은 멈추지 않는다.
    const previousBar = this.bars.at(-2);
    this.boundaryTracker.add(bar.index, previousBar ? transitionEvidence({
      novelty: 1 - similarity(previousBar, bar, p),
      accent: bar.accent,
      brighter: Math.max(0, bar.energy[2] - previousBar.energy[2]),
      bassDrop: Math.max(0, previousBar.energy[0] - bar.energy[0]),
    }) : 0);
    // A confirmed boundary closes the previous section and starts a new one
    // at this bar; its final label is fixed with full-section features.
    // 확정된 경계는 이전 섹션을 닫고 이 마디에서 새 섹션을 시작한다.
    // 닫힌 섹션의 라벨은 전체 특징으로 확정한다.
    if (this.boundaryTracker.confirmedIndex === bar.index && this.sectionBars.length) {
      const closed = this.sectionBars;
      const { label } = labelSection(sectionFeatures(closed), {
        sectionIndex: this.completedSections.length,
        repeat: this.sectionRepeat(closed),
        seenChorus: this.completedSections.some((section) => section.label === "chorus"),
        previousLabel: this.completedSections.at(-1)?.label ?? null,
      });
      this.completedSections.push({ bars: closed, label });
      if (this.completedSections.length > 24) this.completedSections.shift();
      this.sectionBars = [];
    }
    this.sectionBars.push(bar);
    if (this.hold > 0) {
      this.hold--;
      return this.plain({ status: "manual" });
    }
    if (this.bars.length < this.minHistory) return this.unsettled({ status: "collecting" });
    if (!reliableDownbeat) return this.unsettled({ status: "weak" });

    // The original 32-bar window ages out before another complete chorus is available.
    // Hold its phase only while the recent bars repeat the corresponding bars of that chorus.
    const recurringAaba = this.confirmedSong?.pattern === "aaba" && this.bars.length > AABA_BARS
      && repeatScore(this.bars, AABA_BARS, 4, p) >= p.aaba.recurringRepeat;
    const presetBars = this.bars.slice(-PRESET_HISTORY_BARS);
    const song = recurringAaba ? this.confirmedSong : (findAaba(presetBars, p) ?? findBlues(presetBars, p)
      ?? findLearnedForm(this.bars, p, this.previousSong));
    const songReady = song && this.previousSong?.pattern === song.pattern
      && this.previousSong.phase === song.phase && this.previousSong.length === song.length
      && this.previousSong.signature === song.signature;
    this.previousSong = song;
    if (songReady && song.confidence >= p.songMinConfidence) {
      this.confirmedSong = song;
      return this.remember(songProposal(song, bar.index + 1));
    }
    if (!song) this.confirmedSong = null;

    const scores = CANDIDATES.map(length => repeatScore(this.bars, length, 24, p));
    const best = scores[0] >= scores[1] ? 0 : 1;
    const competing = scores[1 - best];
    // Compare improvement over the competing lag's distance from an exact repeat.
    // Cosine scores are close together when both bars share a similar timbre.
    const margin = (scores[best] - competing) / Math.max(0.05, 1 - competing);
    const confidence = 0.65 * scores[best] + 0.35 * Math.min(1, margin / 0.22);
    if (!(scores[best] >= p.repeat.minScore && margin >= p.repeat.minMargin && confidence >= p.repeat.minConfidence)) {
      this.previous = null;
      return this.unsettled({ status: "weak" });
    }

    const phraseBars = CANDIDATES[best];
    const phase = boundaryPhase(presetBars, phraseBars, p);
    const ready = this.previous?.phraseBars === phraseBars && this.previous.phase === phase;
    this.previous = { phraseBars, phase };
    if (!ready) return this.unsettled({ status: "collecting" });

    const atBar = bar.index + 1;
    const boundary = atBar - modulo(atBar - phase, phraseBars);
    return this.remember({ status: "proposal", phraseBars, confidence, atBar, boundary });
  }
}
