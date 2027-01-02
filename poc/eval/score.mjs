/**
 * Boundary scoring for local evaluation (strategy v2 P4, §7).
 *
 * mir_eval-style hit-rate scoring adapted to bar units: a detected boundary
 * hits when a reference boundary lies within the tolerance (strategy reports
 * ±1 bar alongside HR@0.5s/HR@3s). Matching is one-to-one, nearest first, so
 * duplicate detections near one reference count as false positives.
 *
 * 로컬 평가용 경계 채점(전략 v2 P4, §7).
 *
 * mir_eval식 적중률 채점을 마디 단위로 옮겼다: 검출 경계는 허용 오차 안에
 * 참조 경계가 있을 때 적중한다(전략은 HR@0.5s/HR@3s와 함께 ±1마디를
 * 보고한다). 매칭은 가까운 순 일대일이라, 참조 하나 근처의 중복 검출은
 * 오탐으로 센다.
 */

export function scoreBoundaries(reference, detected, toleranceBars = 1) {
  const pairs = [];
  for (const ref of reference) {
    for (const det of detected) {
      const distance = Math.abs(ref - det);
      if (distance <= toleranceBars) pairs.push({ ref, det, distance });
    }
  }
  pairs.sort((a, b) => a.distance - b.distance);
  const usedRef = new Set();
  const usedDet = new Set();
  let hits = 0;
  for (const { ref, det } of pairs) {
    if (usedRef.has(ref) || usedDet.has(det)) continue;
    usedRef.add(ref);
    usedDet.add(det);
    hits++;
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
