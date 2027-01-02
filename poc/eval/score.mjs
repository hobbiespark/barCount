/**
 * Boundary scoring for local evaluation (strategy v2 P4, §7).
 *
 * mir_eval-style hit-rate scoring adapted to bar units: a detected boundary
 * hits when a reference boundary lies within the tolerance (strategy reports
 * ±1 bar alongside HR@0.5s/HR@3s). Match as many pairs as possible, with at
 * most one hit per reference or detected bar position.
 *
 * 로컬 평가용 경계 채점(전략 v2 P4, §7).
 *
 * mir_eval식 적중률 채점을 마디 단위로 옮겼다: 검출 경계는 허용 오차 안에
 * 참조 경계가 있을 때 적중한다(전략은 HR@0.5s/HR@3s와 함께 ±1마디를
 * 보고한다). 한 마디 위치는 한 번만 맞출 수 있으며, 허용 범위 안에서
 * 일대일 적중 건수가 최대가 되도록 센다.
 */

export function scoreBoundaries(reference, detected, toleranceBars = 1) {
  const refs = [...new Set(reference)].sort((a, b) => a - b);
  const detections = [...new Set(detected)].sort((a, b) => a - b);
  let refIndex = 0;
  let detectedIndex = 0;
  let hits = 0;
  while (refIndex < refs.length && detectedIndex < detections.length) {
    const offset = detections[detectedIndex] - refs[refIndex];
    if (offset < -toleranceBars) {
      detectedIndex++;
    } else if (offset > toleranceBars) {
      refIndex++;
    } else {
      // Matching the earliest compatible pair leaves later pairs available.
      hits++;
      refIndex++;
      detectedIndex++;
    }
  }
  const precision = detected.length ? hits / detected.length : 0;
  const recall = reference.length ? hits / reference.length : 0;
  const f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
  return { hits, precision, recall, f1, toleranceBars };
}

/**
 * Annotation shape (JAMS-like, local only, no audio): 
 * { title, boundaries: [barIndex...], sections: [{ startBar, label }] }
 * 주석 형식(JAMS 유사, 로컬 전용, 오디오 없음):
 * { title, boundaries: [마디번호...], sections: [{ startBar, label }] }
 */
export function scoreAnnotation(annotation, detectedBoundaries, toleranceBars = 1) {
  return {
    title: annotation.title ?? null,
    ...scoreBoundaries(annotation.boundaries ?? [], detectedBoundaries, toleranceBars),
  };
}
