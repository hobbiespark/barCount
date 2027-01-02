/**
 * Section boundary probability accumulation (strategy step 1).
 *
 * Instead of deciding a section start from a single bar's transition, evidence
 * accumulates bar by bar with decay, shaped by a hypermetric grid prior:
 * boundaries are far more likely 4 or 8 bars after the previous boundary than
 * off-grid. A boundary confirms only after the minimum section length, and
 * "imminent" is reported before confirmation so the screen can warn about an
 * approaching transition without changing the count.
 *
 * 섹션 경계 확률 축적(전략 1단계).
 *
 * 한 마디의 전환만으로 섹션 시작을 정하지 않고, 증거를 마디마다 감쇠와 함께
 * 축적한다. 하이퍼미터 그리드 prior를 적용해 직전 경계에서 4·8마디 뒤의
 * 경계를 그리드 밖보다 훨씬 그럴듯하게 본다. 경계 확정은 최소 섹션 길이를
 * 지난 뒤에만 하고, 확정 전에 "전환 임박"을 알려 카운트를 바꾸지 않고도
 * 화면이 미리 경고할 수 있게 한다.
 */

export const BOUNDARY_DEFAULTS = {
  // Shortest section that can end in a confirmed boundary.
  // 확정 경계로 끝날 수 있는 가장 짧은 섹션.
  minSectionBars: 4,
  // Accumulated probability needed to confirm a boundary.
  // 경계 확정에 필요한 누적 확률.
  confirmThreshold: 0.72,
  // Accumulated probability that already counts as an approaching transition.
  // 전환 임박으로 볼 누적 확률.
  imminentThreshold: 0.45,
  // Per-bar decay of accumulated evidence, so old transitions fade.
  // 누적 증거의 마디당 감쇠. 오래된 전환 신호는 사라진다.
  decay: 0.85,
};

const clamp01 = (value) => Math.min(1, Math.max(0, value));

/**
 * Hypermetric grid weight for a boundary `barsSince` bars after the previous
 * one. Multiples of 8 are strongest, then 4, then 2; off-grid bars are
 * discounted but not forbidden (tags, breaks and 2-bar additions exist).
 * 직전 경계에서 barsSince마디 뒤 경계의 하이퍼미터 그리드 가중치.
 * 8의 배수가 가장 강하고 다음이 4, 2이며, 그리드 밖은 할인하되 금지하지 않는다
 * (태그·브레이크·2마디 추가가 있기 때문이다).
 */
export function gridWeight(barsSince) {
  if (barsSince <= 0) return 0;
  if (barsSince % 8 === 0) return 1;
  if (barsSince % 4 === 0) return 0.9;
  if (barsSince % 2 === 0) return 0.55;
  return 0.3;
}

/**
 * One bar's transition evidence in 0..1, from the same signals the phrase
 * phase search already uses: harmonic novelty, downbeat accent, brightening
 * and bass drop. Weights match boundaryPhase so both read the same bars.
 * 한 마디의 전환 증거(0~1). 프레이즈 위상 탐색이 이미 쓰는 신호와 같다:
 * 화성 노벨티, 다운비트 액센트, 밝아짐, 베이스 감소. 가중치는 boundaryPhase와
 * 맞춰 두 추정이 같은 마디를 같은 방식으로 읽게 한다.
 */
export function transitionEvidence({ novelty = 0, accent = 0, brighter = 0, bassDrop = 0 } = {}) {
  return clamp01(0.12 * clamp01(novelty) + 0.25 * clamp01(accent)
    + 0.4 * clamp01(brighter) + 0.23 * clamp01(bassDrop));
}

export class BoundaryTracker {
  constructor(options = {}) {
    this.options = { ...BOUNDARY_DEFAULTS, ...options };
    this.reset();
  }

  reset() {
    this.probability = 0;
    this.lastBoundaryIndex = null;
    this.lastIndex = null;
    this.boundaries = [];
    this.confirmedIndex = null;
  }

  /**
   * Marks a known section start (song start, manual phase correction) without
   * treating it as a detected boundary.
   * 알려진 섹션 시작(곡 시작, 수동 위상 교정)을 감지된 경계로 치지 않고 표시한다.
   */
  anchor(index) {
    this.lastBoundaryIndex = index;
    this.lastIndex = index;
    this.probability = 0;
    this.confirmedIndex = null;
  }

  /**
   * Feeds one finished bar. `evidence` is transitionEvidence() output for the
   * move into this bar. Returns the snapshot after this bar.
   * 끝난 마디 하나를 넣는다. evidence는 이 마디로 들어오는 전환의
   * transitionEvidence() 값이다. 이 마디 뒤의 스냅샷을 돌려준다.
   */
  add(index, evidence = 0) {
    const { minSectionBars, confirmThreshold, decay } = this.options;
    this.confirmedIndex = null;
    if (this.lastIndex != null && index !== this.lastIndex + 1) this.reset();
    this.lastIndex = index;
    if (this.lastBoundaryIndex == null) {
      // The first heard bar anchors the grid; it is not evidence of a boundary.
      // 처음 들은 마디는 그리드의 기준점일 뿐 경계 증거가 아니다.
      this.lastBoundaryIndex = index;
      return this.snapshot();
    }
    const barsSince = index - this.lastBoundaryIndex;
    // A strong real transition rarely maxes every signal at once, so evidence is
    // scaled before the grid weight; otherwise confirmation would need a
    // textbook-perfect boundary that live music does not produce.
    // 실제 강한 전환도 모든 신호가 동시에 최대가 되지는 않으므로, 그리드
    // 가중치 전에 증거를 키운다. 그러지 않으면 실연주에 없는 교과서적
    // 경계에서만 확정된다.
    const shaped = clamp01(evidence * 1.5) * gridWeight(barsSince);
    this.probability = 1 - (1 - this.probability * decay) * (1 - shaped);
    if (barsSince >= minSectionBars && this.probability >= confirmThreshold) {
      this.lastBoundaryIndex = index;
      this.confirmedIndex = index;
      this.boundaries.push(index);
      if (this.boundaries.length > 64) this.boundaries.shift();
      this.probability = 0;
    }
    return this.snapshot();
  }

  snapshot() {
    const barsSince = this.lastBoundaryIndex == null || this.lastIndex == null
      ? 0 : this.lastIndex - this.lastBoundaryIndex;
    return {
      probability: Math.round(this.probability * 1000) / 1000,
      imminent: this.probability >= this.options.imminentThreshold,
      confirmed: this.confirmedIndex != null,
      confirmedIndex: this.confirmedIndex,
      barsSinceBoundary: barsSince,
      // Bars until the next 4-bar grid point, for "transition soon" display.
      // 다음 4마디 그리드 지점까지 남은 마디. "전환 임박" 표시용.
      barsToGrid: barsSince === 0 ? 0 : (4 - barsSince % 4) % 4,
      boundaries: [...this.boundaries],
    };
  }
}

/**
 * Whether a form proposal may apply itself right now (strategy step 2).
 * Applying happens only at a boundary: either a section boundary just
 * confirmed, or the proposal's own cycle starts at this bar. Mid-cycle
 * proposals wait, and a held (unstable) proposal never applies.
 * 구조 제안을 지금 자동 적용해도 되는지(전략 2단계).
 * 적용은 경계에서만 한다: 섹션 경계가 방금 확정됐거나, 제안의 코러스가
 * 이 마디에서 시작할 때다. 코러스 중간 제안은 기다리고, 흔들려 유지 중인
 * 제안은 적용하지 않는다.
 */
// v2 strategy gate: no automatic switch below this confidence, however
// clean the boundary looks. Weaker proposals stay visible as suggestions.
// v2 전략 게이트: 경계가 아무리 깨끗해도 이 신뢰도 아래에서는 자동
// 전환하지 않는다. 약한 제안은 제안으로만 보인다.
export const AUTO_APPLY_MIN_CONFIDENCE = 0.8;

/**
 * BC-03 decision (2027-01-02): automatic switching at 0.80 or higher is allowed by default
 * under the user's toggle (Settings > Automatic form switch). With the toggle off, the same
 * candidate stays visible and waits for the user's manual accept instead.
 * BC-03 결정(2027-01-02): 0.80 이상 자동 전환을 사용자 토글(설정 > 자동 구조 전환)
 * 아래에서 기본 허용한다. 토글을 끄면 같은 후보가 보이기만 하고 사용자의 수동
 * 수락을 기다린다.
 */
export function shouldAutoApply({ status, held, atBar, boundary, sectionBoundary, confidence } = {}, { autoSwitch = true } = {}) {
  if (!autoSwitch) return false;
  if (status !== "proposal" || held) return false;
  if (!(confidence >= AUTO_APPLY_MIN_CONFIDENCE)) return false;
  if (sectionBoundary?.confirmed) return true;
  return Number.isInteger(atBar) && atBar === boundary;
}
