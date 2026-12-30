// Beat clock. Nudges tempo and phase with the estimate that arrives every 0.5 s and predicts the beats in between.
// The screen and the voice read only this clock. All times are in seconds on the time axis of the input audio.
// 박 시계. 0.5초마다 오는 추정값으로 템포와 위상을 조금씩 고치고, 그 사이의 박은 예측한다.
// 화면과 음성은 이 시계만 본다. 모든 시각은 초 단위이며 입력 소리의 시간축을 따른다.

const BEATS = 4;
const MIN_CONFIDENCE = 0.55;
// Consecutive matching estimates needed to start counting.
// 연속으로 맞아야 카운트를 시작하는 횟수
const AGREE_TO_START = 2;
// Consecutive estimates that disagree with the clock before it moves to them.
// 시계와 다른 추정이 이만큼 이어지면 옮겨 간다
const AGREE_TO_JUMP = 4;
// Consecutive double-tempo or half-tempo estimates before the clock follows them.
// 두 배나 절반 템포라는 추정이 이만큼 이어지면 따른다
const AGREE_TO_CHANGE_OCTAVE = 12;
// Seconds.
// 초
const LOST_AFTER = 8;

const mod = (a, n) => ((a % n) + n) % n;
const wrap = (x, period) => x - Math.round(x / period) * period;

export class BeatClock {
  constructor() {
    this.reset();
  }

  reset() {
    this.running = false;
    this.period = 0;
    // Time of beat number anchorIndex.
    // anchorIndex번째 박의 시각
    this.anchorTime = 0;
    this.anchorIndex = 0;
    // Beat number of the first beat of bar 1.
    // 1마디 첫 박의 번호
    this.barStart = 0;
    this.evidence = [0, 0, 0, 0];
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
    this.lastGood = 0;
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
      if (this.running && now - this.lastGood > LOST_AFTER) this.reset();
      return;
    }
    const time = est.time + (this.halfShift ? est.period / 2 : 0);

    if (!this.running) {
      if (this.#agrees(est.period, time, AGREE_TO_START)) this.#start(est, time, now);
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
      this.#nudge(time, foldedPeriod, error);
      // For some songs the model alternates between two tempos, so switch only when the other one persists.
      // If the user has set beat 1 or the tempo, trust the current count and do not switch.
      // 모델이 두 템포 사이를 오가는 곡이 있어, 오래 이어질 때만 옮긴다.
      // 사용자가 첫 박이나 템포를 정했으면 지금 세는 방식이 맞다고 보고 옮기지 않는다.
      this.octaveVotes = octave === 0 || this.barLocked || this.tempoLocked ? 0 : this.octaveVotes + 1;
      if (this.octaveVotes >= AGREE_TO_CHANGE_OCTAVE) this.#changeOctave(2 ** -octave, now);
      this.#collectDownbeats(est);
      return;
    }
    if (this.#agrees(est.period, time, AGREE_TO_JUMP)) {
      // A different tempo means a different song, so drop the beat 1 and chorus position set for the previous one.
      // 템포 자체가 달라졌으면 다른 곡으로 보고, 앞 곡에 맞춘 첫 박과 코러스 위치를 버린다.
      if (Math.abs(ratio - 1) >= 0.08) {
        this.reset();
        this.#start(est, time, now);
      } else this.#jump(est, time, now);
    } else if (now - this.lastGood > LOST_AFTER) this.reset();
  }

  /**
   * Counts whether `need` consistent estimates have arrived in a row.
   * 서로 이어지는 추정이 need번 연속으로 왔는지 센다.
   */
  #agrees(period, time, need) {
    const p = this.pending;
    const same =
      p && Math.abs(period / p.period - 1) < 0.06 && Math.abs(wrap(time - p.time, period)) < 0.18 * period;
    this.pending = { period, time, count: same ? p.count + 1 : 1 };
    return this.pending.count >= need;
  }

  #start(est, time, now) {
    this.running = true;
    this.period = est.period;
    this.anchorTime = time;
    this.anchorIndex = 0;
    this.evidence = [0, 0, 0, 0];
    this.pending = null;
    this.lastGood = now;
    this.#collectDownbeats(est);
    this.barStart = this.#bestPhase();
    // Start counting from 1 at the next bar.
    // 카운트는 다음에 오는 마디부터 1로 센다.
    while (this.timeOf(this.barStart) < now - this.period) this.barStart += BEATS;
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
  #jump(est, time, now) {
    const oldPosition = this.indexAt(time) - this.barStart;
    const bar = Math.floor(oldPosition / BEATS);
    this.period = est.period / 2 ** Math.round(Math.log2(est.period / this.period));
    this.octaveVotes = 0;
    this.anchorTime = time;
    this.anchorIndex = 0;
    this.pending = null;
    this.lastGood = now;
    this.evidence = [0, 0, 0, 0];
    this.barStart = -Math.round(oldPosition);
    this.#collectDownbeats(est);
    if (!this.barLocked) {
      const phase = this.#bestPhase();
      // First beat of the current bar (0 or less).
      // 지금 마디의 첫 박(0 이하)
      const start = -mod(-phase, BEATS);
      this.barStart = start - bar * BEATS;
    }
  }

  /**
   * Multiplies the tempo by factor. The first beat of the current bar and the bar number stay the same.
   * 템포를 factor배로 바꾼다. 지금 마디의 첫 박과 마디 번호는 그대로 둔다.
   */
  #changeOctave(factor, time) {
    const bar = Math.floor((this.indexAt(time) - this.barStart) / BEATS);
    this.anchorTime = this.timeOf(this.barStart + bar * BEATS);
    this.anchorIndex = 0;
    this.period /= factor;
    this.barStart = -bar * BEATS;
    this.pending = null;
    this.octaveVotes = 0;
    this.evidence = [0, 0, 0, 0];
  }

  #collectDownbeats(est) {
    for (let i = 0; i < BEATS; i++) this.evidence[i] *= 0.85;
    for (const { time, downbeat } of est.beats) {
      const position = this.indexAt(time);
      const index = Math.round(position);
      if (Math.abs(position - index) > 0.2) continue;
      this.evidence[mod(index, BEATS)] += downbeat;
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
    if (!this.running) return false;
    this.barStart = Math.round(this.indexAt(time));
    this.barLocked = true;
    this.formSet = formSet;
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

  /**
   * A factor of 2 counts twice as fast and 0.5 counts half as fast. The first beat of the current bar stays the same.
   * factor 2는 두 배 빠르게, 0.5는 절반으로 센다. 지금 마디의 첫 박은 그대로 둔다.
   */
  scaleTempo(factor, time) {
    if (!this.running) return;
    const bpm = this.bpm * factor;
    if (bpm < 40 || bpm > 400) return;
    this.#changeOctave(factor, time);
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
