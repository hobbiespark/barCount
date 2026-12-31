// Beat clock. Nudges tempo and phase with each estimate and predicts the beats in between.
// The screen and the voice read only this clock. All times are in seconds on the time axis of the input audio.
// 박 시계. 추정값이 올 때마다 템포와 위상을 조금씩 고치고, 그 사이의 박은 예측한다.
// 화면과 음성은 이 시계만 본다. 모든 시각은 초 단위이며 입력 소리의 시간축을 따른다.

const BEATS = 4;
export const MIN_CONFIDENCE = 0.55;
// Consecutive matching estimates needed to start counting.
// 연속으로 맞아야 카운트를 시작하는 횟수
export const AGREE_TO_START = 2;
// Consecutive estimates that disagree with the clock before it moves to them.
// 시계와 다른 추정이 이만큼 이어지면 옮겨 간다
export const AGREE_TO_JUMP = 4;
// Consecutive double-tempo or half-tempo estimates before the clock follows them.
// 두 배나 절반 템포라는 추정이 이만큼 이어지면 따른다
export const AGREE_TO_CHANGE_OCTAVE = 12;

// --- Adaptive fast tracing / 적응형 빠른 추적 ---
// Consecutive matching estimates after which the clock trusts its own count. The latch clears when the clock
// starts again, jumps or changes tempo; a pending disagreement does not clear it, so a real change can be
// confirmed by the shorter gates below.
// 연속으로 일치한 추정이 이만큼 오면 시계가 자기 카운트를 믿는다. 시작·점프·템포 변경 때 풀린다.
// 아직 확인 중인 불일치는 풀지 않으므로, 진짜 변경은 아래 짧은 기준으로 빨리 확인할 수 있다.
export const SETTLE_AFTER = 6;
// Only estimates at or above this score use the shorter gates. Lower confidence keeps the conservative gates,
// so a drum break or a misread estimate cannot move the count by itself.
// 이 점수 이상인 추정만 짧은 기준을 쓴다. 낮은 신뢰도에서는 보수적인 기준을 유지해,
// 드럼 브레이크나 잘못 읽은 추정이 혼자 카운트를 옮기지 못한다.
export const FAST_CONFIDENCE = 0.72;
// Short gates after settling with high confidence: 2 votes instead of 4, 6 instead of 12.
// At the 0.25 s fast cadence that is 0.5 s and 1.5 s (before: 2.0 s and 6.0 s at 0.5 s).
// 안정화 후 높은 신뢰도일 때의 짧은 기준: 4번 대신 2번, 12번 대신 6번.
// 0.25초 간격이면 0.5초·1.5초(이전: 0.5초 간격에서 2.0초·6.0초).
export const AGREE_TO_JUMP_FAST = 2;
export const AGREE_TO_CHANGE_OCTAVE_FAST = 6;
// Seconds.
// 초
const LOST_AFTER = 8;
// The evidence for beat 1 fades by this factor per EVIDENCE_STEP seconds of music, whatever the inference interval is.
// 첫 박의 근거는 추론 간격과 상관없이 음악 EVIDENCE_STEP초마다 이 비율로 줄어든다.
const EVIDENCE_DECAY = 0.85;
const EVIDENCE_STEP = 0.5;

// Transition events kept for the opt-in tuning log. Bounded so a caller that never drains cannot grow memory.
// 옵트인 조정 기록으로 넘길 전환 이벤트. 받아 가지 않는 호출자가 있어도 메모리가 늘지 않게 상한을 둔다.
const MAX_EVENTS = 64;

const mod = (a, n) => ((a % n) + n) % n;
const wrap = (x, period) => x - Math.round(x / period) * period;
const round = (value, digits = 2) => (Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null);

export class BeatClock {
  /**
   * @param {{adaptive?: boolean}} options adaptive=false keeps the conservative agreement gates.
   *   adaptive=false면 보수적인 합의 기준을 그대로 쓴다.
   */
  constructor(options = {}) {
    this.options = { adaptive: true, ...options };
    this.events = [];
    this.reset();
  }

  reset(reason = "reset") {
    // Only a clock that was counting has a run to end.
    // 세고 있던 시계만 끝나는 구간이 있다.
    const before = this.running && this.period > 0 ? { bpm: round(60 / this.period, 1), period: round(this.period, 4) } : null;
    this.running = false;
    this.period = 0;
    // Time of beat number anchorIndex.
    // anchorIndex번째 박의 시각
    this.anchorTime = 0;
    this.anchorIndex = 0;
    // Beat number of the first beat of bar 1.
    // 1마디 첫 박의 번호
    this.barStart = 0;
    this.#clearEvidence();
    // Whether the user has set beat 1.
    // 사용자가 첫 박을 정했는가
    this.barLocked = false;
    // Whether the user has set the start of the chorus or phrase.
    // 사용자가 코러스나 프레이즈의 시작을 정했는가
    this.formSet = false;
    // Whether the user has chosen double or half tempo.
    // 사용자가 두 배나 절반을 골랐는가
    this.tempoLocked = false;
    this.halfShift = false;
    this.pending = null;
    this.octaveVotes = 0;
    this.octaveHighVotes = 0;
    this.goodVotes = 0;
    // Whether the clock has settled and may use the shorter gates.
    // 시계가 안정화되어 짧은 기준을 쓸 수 있는가
    this.settled = false;
    this.lastGood = 0;
    if (before) this.#emit("barcount.clock.reset", { reason, ...before });
  }

  /**
   * Transition events since the last call, as { event, payload } pairs.
   * 지난 호출 이후의 전환 이벤트. { event, payload } 쌍
   */
  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  #emit(event, payload) {
    this.events.push({ event, payload });
    if (this.events.length > MAX_EVENTS) this.events.shift();
  }

  timeOf(index) {
    return this.anchorTime + (index - this.anchorIndex) * this.period;
  }

  indexAt(time) {
    return this.anchorIndex + (time - this.anchorTime) / this.period;
  }

  /**
   * @param {object|null} est Result of serializeEstimate.
   *   serializeEstimate의 결과
   * @param {number} now End time of the audio used for the estimate.
   *   추정에 쓴 소리의 끝 시각
   */
  update(est, now) {
    if (!est || est.confidence < MIN_CONFIDENCE) {
      if (this.running && now - this.lastGood > LOST_AFTER) this.reset("lost");
      return;
    }
    const time = est.time + (this.halfShift ? est.period / 2 : 0);

    if (!this.running) {
      const vote = this.#vote(est.period, time, false);
      if (vote.count >= AGREE_TO_START) this.#start(est, time, now);
      return;
    }

    // Double-tempo and half-tempo estimates share the same beat positions, so fold them to the current tempo before comparing.
    // 두 배나 절반으로 읽은 추정도 박의 자리는 같으므로, 지금 템포로 접어서 비교한다.
    const octave = Math.round(Math.log2(est.period / this.period));
    const foldedPeriod = est.period / 2 ** octave;
    const ratio = foldedPeriod / this.period;
    const error = wrap(time - this.timeOf(Math.round(this.indexAt(time))), Math.min(est.period, this.period));

    if (Math.abs(ratio - 1) < 0.08 && Math.abs(error) < 0.2 * this.period) {
      this.pending = null;
      this.lastGood = now;
      // Settle after consecutive matching estimates.
      // 일치하는 추정이 이어지면 안정화한다.
      if (!this.settled && ++this.goodVotes >= SETTLE_AFTER) this.settled = true;
      this.#nudge(time, foldedPeriod, error);
      // For some songs the model alternates between two tempos, so switch only when the other one persists.
      // If the user has set beat 1 or the tempo, trust the current count and do not switch.
      // After settling, high-confidence votes need half as many; low confidence keeps the full count.
      // 모델이 두 템포 사이를 오가는 곡이 있어, 오래 이어질 때만 옮긴다.
      // 사용자가 첫 박이나 템포를 정했으면 지금 세는 방식이 맞다고 보고 옮기지 않는다.
      // 안정화 뒤에는 신뢰도가 높은 표만 절반으로 센다. 신뢰도가 낮으면 원래 횟수를 다 채워야 한다.
      const fast = this.options.adaptive && this.settled;
      const high = est.confidence >= FAST_CONFIDENCE;
      const locked = octave === 0 || this.barLocked || this.tempoLocked;
      this.octaveVotes = locked ? 0 : this.octaveVotes + 1;
      this.octaveHighVotes = locked || !high ? 0 : this.octaveHighVotes + 1;
      const octaveReached =
        this.octaveVotes >= AGREE_TO_CHANGE_OCTAVE || (fast && this.octaveHighVotes >= AGREE_TO_CHANGE_OCTAVE_FAST);
      if (octaveReached) this.#changeOctave(2 ** -octave, now, "auto", est.confidence);
      this.#collectDownbeats(est, now);
      return;
    }

    // A disagreement breaks the consecutive run before the clock has settled.
    // 안정화되기 전에는 어긋난 추정이 연속 일치 횟수를 끊는다.
    if (!this.settled) this.goodVotes = 0;
    const vote = this.#vote(est.period, time, est.confidence >= FAST_CONFIDENCE);
    const need = this.options.adaptive && this.settled && vote.high ? AGREE_TO_JUMP_FAST : AGREE_TO_JUMP;
    if (vote.count >= need) {
      // A different tempo means a different song, so drop the beat 1 and chorus position set for the previous one.
      // 템포 자체가 달라졌으면 다른 곡으로 보고, 앞 곡에 맞춘 첫 박과 코러스 위치를 버린다.
      if (Math.abs(ratio - 1) >= 0.08) {
        this.reset("tempo");
        this.#start(est, time, now);
      } else this.#jump(est, time, now, est.confidence);
    } else if (now - this.lastGood > LOST_AFTER) this.reset("lost");
  }

  /**
   * Adds one vote for `need` consistent estimates in a row. `high` is true only when every vote in the run is high confidence.
   * need번 연속으로 맞는 추정을 센다. high는 이어진 표가 모두 높은 신뢰도일 때만 참이다.
   */
  #vote(period, time, high = false) {
    const p = this.pending;
    const same =
      p && Math.abs(period / p.period - 1) < 0.06 && Math.abs(wrap(time - p.time, period)) < 0.18 * period;
    this.pending = { period, time, count: same ? p.count + 1 : 1, high: same ? p.high && high : high };
    return this.pending;
  }

  #start(est, time, now) {
    this.running = true;
    this.period = est.period;
    this.anchorTime = time;
    this.anchorIndex = 0;
    this.#clearEvidence();
    this.pending = null;
    this.lastGood = now;
    this.goodVotes = 0;
    this.settled = false;
    this.octaveHighVotes = 0;
    this.#collectDownbeats(est, now);
    this.barStart = this.#bestPhase();
    // Start counting from 1 at the next bar.
    // 카운트는 다음에 오는 마디부터 1로 센다.
    while (this.timeOf(this.barStart) < now - this.period) this.barStart += BEATS;
    this.#emit("barcount.clock.start", {
      at: round(now, 2),
      bpm: round(60 / this.period, 1),
      period: round(this.period, 4),
      confidence: round(est.confidence, 3),
    });
  }

  #nudge(time, period, error) {
    const index = Math.round(this.indexAt(time));
    this.anchorTime = this.timeOf(index) + 0.4 * error;
    this.anchorIndex = index;
    this.period += 0.3 * (period - this.period);
  }

  /**
   * Same tempo, but the beats have shifted a lot. Continue as close as possible to the current position.
   * 템포는 같은데 박의 자리가 크게 달라졌을 때. 지금 세던 자리에 가장 가깝게 이어 간다.
   */
  #jump(est, time, now, confidence) {
    const fromBpm = 60 / this.period;
    const oldPosition = this.indexAt(time) - this.barStart;
    const bar = Math.floor(oldPosition / BEATS);
    this.period = est.period / 2 ** Math.round(Math.log2(est.period / this.period));
    this.octaveVotes = 0;
    this.octaveHighVotes = 0;
    this.anchorTime = time;
    this.anchorIndex = 0;
    this.pending = null;
    this.lastGood = now;
    this.#clearEvidence();
    this.goodVotes = 0;
    this.settled = false;
    this.barStart = -Math.round(oldPosition);
    this.#collectDownbeats(est, now);
    if (!this.barLocked) {
      const phase = this.#bestPhase();
      // First beat of the current bar (0 or less).
      // 지금 마디의 첫 박(0 이하)
      const start = -mod(-phase, BEATS);
      this.barStart = start - bar * BEATS;
    }
    this.#emit("barcount.clock.jump", {
      at: round(now, 2),
      fromBpm: round(fromBpm, 1),
      bpm: round(60 / this.period, 1),
      period: round(this.period, 4),
      confidence: round(confidence, 3),
      barLocked: this.barLocked,
    });
  }

  /**
   * Multiplies the tempo by factor. The first beat of the current bar and the bar number stay the same.
   * 템포를 factor배로 바꾼다. 지금 마디의 첫 박과 마디 번호는 그대로 둔다.
   * source is "auto" for the octave vote and "user" when the user pressed ÷2 or ×2 (logged as a correction label instead).
   * source가 "auto"면 자동 표에 따른 변경이고, "user"면 사용자가 ÷2·×2를 누른 것이다(이때는 보정 라벨로 따로 기록).
   */
  #changeOctave(factor, time, source = "auto", confidence = null) {
    const fromBpm = 60 / this.period;
    const bar = Math.floor((this.indexAt(time) - this.barStart) / BEATS);
    this.anchorTime = this.timeOf(this.barStart + bar * BEATS);
    this.anchorIndex = 0;
    this.period /= factor;
    this.barStart = -bar * BEATS;
    this.pending = null;
    this.octaveVotes = 0;
    this.octaveHighVotes = 0;
    this.goodVotes = 0;
    this.settled = false;
    this.#clearEvidence();
    if (source === "auto") {
      this.#emit("barcount.clock.octave_change", {
        at: round(time, 2),
        factor,
        fromBpm: round(fromBpm, 1),
        bpm: round(60 / this.period, 1),
        period: round(this.period, 4),
        confidence: confidence == null ? null : round(confidence, 3),
      });
    }
  }

  #clearEvidence() {
    this.evidence = [0, 0, 0, 0];
    this.evidenceAt = null;
  }

  #collectDownbeats(est, now) {
    // Estimates share most of their 10 s window. At the fast interval each one adds and fades half as much, so the
    // clock remembers the same length of music as at 0.5 s. An estimate never counts for more than one step.
    // 추정끼리는 10초 창의 대부분이 겹친다. 빠른 간격에서는 한 번에 더하고 줄이는 양도 절반이라,
    // 0.5초 간격일 때와 같은 길이의 음악을 기억한다. 추정 하나는 한 단계보다 크게 세지 않는다.
    const step = this.evidenceAt === null ? 1 : Math.min(1, Math.max(0, (now - this.evidenceAt) / EVIDENCE_STEP));
    this.evidenceAt = now;
    for (let i = 0; i < BEATS; i++) this.evidence[i] *= EVIDENCE_DECAY ** step;
    for (const { time, downbeat } of est.beats) {
      const position = this.indexAt(time);
      const index = Math.round(position);
      if (Math.abs(position - index) > 0.2) continue;
      this.evidence[mod(index, BEATS)] += downbeat * step;
    }
    if (this.barLocked) return;
    const best = this.#bestPhase();
    const current = mod(this.barStart, BEATS);
    // Move beat 1 only when another beat is clearly ahead, so that small differences do not make it flip back and forth.
    // 근소한 차이로 첫 박이 왔다 갔다 하지 않게, 뚜렷이 앞설 때만 옮긴다.
    if (best !== current && this.evidence[best] > 1.6 * this.evidence[current] + 2) {
      this.barStart += wrap(best - current, BEATS);
    }
  }

  #bestPhase() {
    return this.evidence.indexOf(Math.max(...this.evidence));
  }

  /**
   * How clear beat 1 is, from 0 (unknown) to 1 (certain).
   * 첫 박이 얼마나 뚜렷한지. 0(모름)에서 1(확실)까지
   */
  get barConfidence() {
    if (this.barLocked) return 1;
    const sorted = [...this.evidence].sort((a, b) => b - a);
    return sorted[0] > 0 ? 1 - sorted[1] / sorted[0] : 0;
  }

  get bpm() {
    return this.running ? 60 / this.period : 0;
  }

  /**
   * Count at the given time. bar is 0 for bar 1, and beat is 1 to 4.
   * 시각 time의 카운트. bar는 1마디를 0으로 하는 번호, beat는 1~4
   */
  countAt(time) {
    if (!this.running) return null;
    const position = this.indexAt(time);
    const index = Math.floor(position);
    const relative = index - this.barStart;
    const beat = mod(relative, BEATS) + 1;
    const bar = Math.floor(relative / BEATS);
    return { bar, beat, index, progress: position - index };
  }

  // --- User controls ---
  // --- 사용자 조작 ---

  /**
   * Marks the nearest beat as the first beat of bar 1. Set formSet=false for beat-only correction.
   * 누른 순간에 가장 가까운 박을 1마디의 첫 박으로 삼는다. 첫 박만 맞출 때는 formSet=false.
   */
  markOne(time, formSet = true) {
    return this.anchorBeat(Math.round(this.indexAt(time)), formSet);
  }

  anchorBeat(index, formSet = true) {
    if (!this.running || !Number.isInteger(index)) return false;
    this.barStart = index;
    this.barLocked = true;
    this.formSet = formSet;
    return true;
  }

  snapshot() {
    const { running, anchorTime, anchorIndex, period, barStart, barLocked, formSet, tempoLocked, halfShift } = this;
    return { running, anchorTime, anchorIndex, period, barStart, barLocked, formSet, tempoLocked, halfShift };
  }

  restore(state) {
    if (!this.running || !state.running) return false;
    Object.assign(this, state);
    return true;
  }

  // A changed form or timing correction requires a new structural anchor.
  // 구조나 박 위치가 바뀌면 구조 시작점을 다시 맞춰야 한다.
  clearForm() {
    this.formSet = false;
  }

  /**
   * Keeps the beats and moves only the bar number forward by `bars`.
   * 박은 그대로 두고 마디 번호만 bars만큼 앞으로 옮긴다.
   */
  shiftBars(bars) {
    if (!this.running) return;
    this.barStart -= bars * BEATS;
    this.barLocked = true;
    this.formSet = true;
  }

  shiftBeat(beats) {
    if (!this.running) return;
    this.barStart += beats;
    this.barLocked = true;
  }

  shiftHalf() {
    if (!this.running) return;
    this.halfShift = !this.halfShift;
    this.anchorTime += (this.halfShift ? 1 : -1) * (this.period / 2);
  }

  shiftAnchorHalf(direction) {
    if (!this.running) return;
    // The model uses a two-state half-beat phase. Move one whole beat as well
    // when toggling that phase would otherwise shift the anchor in the opposite direction.
    const phaseDirection = this.halfShift ? -1 : 1;
    this.shiftHalf();
    this.shiftBeat((direction - phaseDirection) / 2);
  }

  /**
   * A factor of 2 counts twice as fast and 0.5 counts half as fast. The first beat of the current bar stays the same.
   * factor 2는 두 배 빠르게, 0.5는 절반으로 센다. 지금 마디의 첫 박은 그대로 둔다.
   */
  scaleTempo(factor, time) {
    if (!this.running) return;
    const bpm = this.bpm * factor;
    if (bpm < 40 || bpm > 400) return;
    this.#changeOctave(factor, time, "user");
    this.tempoLocked = true;
  }

  /**
   * Clears what the user has set and returns to automatic decisions.
   * 사용자가 정한 것을 풀고 자동 판단으로 돌아간다.
   */
  releaseLocks() {
    this.barLocked = false;
    this.formSet = false;
    this.tempoLocked = false;
    if (this.halfShift) this.shiftHalf();
  }
}
