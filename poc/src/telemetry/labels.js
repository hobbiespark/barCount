// Pure helpers that turn clock states into tuning log values. Kept apart from the page so Node can test them.
// 시계 상태를 조정 기록 값으로 바꾸는 순수 함수. Node에서 시험할 수 있게 화면 코드와 나눈다.

const BEATS = 4;
const round = (value, digits = 3) => (Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null);

/**
 * The "estimated -> corrected -> delta" part of a correction label. Returns null when nothing was corrected.
 * deltaBeats is how far the count moved within a bar, from -2 to 1 (half shift: 0.5 or -0.5). Bar numbers restart when
 * the user marks beat 1, so they are kept apart and never enter the delta. A tempo change has no beat delta.
 * 보정 라벨의 "추정 -> 보정 -> 차이" 부분. 바뀐 것이 없으면 null을 돌려준다.
 * deltaBeats는 한 마디 안에서 카운트가 움직인 거리로 -2~1이다(반 박 이동은 0.5 또는 -0.5). 첫 박을 누르면 마디 번호가
 * 새로 시작하므로 마디는 따로 남기고 차이에 섞지 않는다. 템포 변경에는 박 차이가 없다.
 */
export function correctionDelta(kind, before, after) {
  if (before.bpm == null || after.bpm == null) return null;
  const deltaBpm = round(after.bpm - before.bpm, 1);
  if (kind === "tempo" && deltaBpm === 0) return null;
  let deltaBeats = null;
  if (kind === "halfShift") deltaBeats = after.halfShift ? 0.5 : -0.5;
  else if (kind !== "tempo" && before.beat != null && after.beat != null) {
    deltaBeats = ((after.beat - before.beat + BEATS / 2 + BEATS) % BEATS) - BEATS / 2;
  }
  return {
    estimatedBpm: before.bpm,
    correctedBpm: after.bpm,
    deltaBpm,
    estimatedBeat: before.beat,
    correctedBeat: after.beat,
    estimatedBar: before.bar,
    correctedBar: after.bar,
    deltaBeats,
    deltaMs: deltaBeats != null && before.period != null ? Math.round(deltaBeats * before.period * 1000) : null,
  };
}

/**
 * How far the model beat is from the clock beat, in seconds, wrapped to half a beat.
 * A half shift chosen by the user moves the clock on purpose, so it is not counted as an error.
 * 모델이 찾은 박이 시계의 박에서 얼마나 떨어졌는지(초). 반 박 안으로 접는다.
 * 사용자가 고른 반 박 이동은 일부러 옮긴 것이므로 오차로 세지 않는다.
 */
export function clockError(estimate, clock) {
  const time = estimate.time + (clock.halfShift ? estimate.period / 2 : 0);
  const beatPeriod = Math.min(estimate.period, clock.period);
  const raw = time - clock.timeOf(Math.round(clock.indexAt(time)));
  return round(raw - Math.round(raw / beatPeriod) * beatPeriod, 3);
}
