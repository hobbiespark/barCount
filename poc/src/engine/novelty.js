/**
 * Bar self-similarity novelty (strategy v2 P4).
 *
 * Foote's checkerboard kernel over a bar self-similarity matrix (SSM) is the
 * classic boundary cue: similarity is high inside a section and low across a
 * boundary, so the kernel response peaks at section starts. The full kernel
 * needs future bars, so live listening uses a causal form: the current bar
 * is compared against the previous window instead of only the previous bar,
 * which keeps a single varied bar inside a repeated section from reading as
 * a transition. The symmetric kernel stays available for delayed
 * re-estimation and offline evaluation.
 *
 * 마디 자기유사도 새로움(전략 v2 P4).
 *
 * 마디 자기유사도 행렬(SSM) 위의 Foote 체커보드 커널은 고전적인 경계
 * 단서다. 섹션 안에서는 유사도가 높고 경계를 가로지르면 낮아, 커널 응답이
 * 섹션 시작에서 정점을 찍는다. 전체 커널은 미래 마디가 필요하므로 실시간
 * 청취에서는 인과 형태를 쓴다: 현재 마디를 직전 마디만이 아니라 직전 창과
 * 비교해, 반복 섹션 안의 변주 한 마디가 전환으로 읽히지 않게 한다.
 * 대칭 커널은 지연 재추정과 오프라인 평가용으로 남긴다.
 */

const clamp01 = (value) => Math.min(1, Math.max(0, value));

/**
 * Self-similarity matrix of bars under a similarity function.
 * 유사도 함수로 만든 마디 자기유사도 행렬.
 */
export function selfSimilarity(bars, similarity) {
  return bars.map((a) => bars.map((b) => clamp01(similarity(a, b))));
}

/**
 * Foote checkerboard novelty at each position of an SSM. `halfWidth` is the
 * kernel half-width in bars (4 or 8 in the strategy). Positions too close to
 * either end for a full kernel return 0: no future, no verdict.
 * SSM 각 위치의 Foote 체커보드 새로움. halfWidth는 마디 단위 커널 반폭
 * (전략상 4 또는 8)이다. 전체 커널이 들어가지 않는 양끝 위치는 0을
 * 돌려준다: 미래가 없으면 판정도 없다.
 */
export function checkerboardNovelty(ssm, halfWidth = 4) {
  const n = ssm.length;
  const out = new Array(n).fill(0);
  for (let center = halfWidth; center + halfWidth <= n; center++) {
    let within = 0;
    let across = 0;
    let count = 0;
    for (let i = 0; i < halfWidth; i++) {
      for (let j = 0; j < halfWidth; j++) {
        within += ssm[center - halfWidth + i][center - halfWidth + j]
          + ssm[center + i][center + j];
        across += ssm[center - halfWidth + i][center + j]
          + ssm[center + i][center - halfWidth + j];
        count++;
      }
    }
    // Mean within-block similarity minus mean across-block similarity.
    // 블록 안 평균 유사도에서 블록 간 평균 유사도를 뺀 값.
    out[center] = clamp01((within - across) / (2 * count));
  }
  return out;
}

/**
 * Causal novelty of the newest bar: 1 minus its mean similarity to the
 * previous `window` bars. A bar that still resembles the recent section is
 * not novel even if it differs from its immediate predecessor; a bar unlike
 * anything recent is. Returns 0 with no history.
 * 가장 새 마디의 인과적 새로움: 직전 window개 마디와의 평균 유사도를
 * 1에서 뺀 값. 최근 섹션과 닮은 마디는 직전 마디와 달라도 새롭지 않고,
 * 최근 무엇과도 닮지 않은 마디는 새롭다. 이력이 없으면 0이다.
 */
export function causalNovelty(bars, similarity, window = 4) {
  if (bars.length < 2) return 0;
  const current = bars.at(-1);
  const previous = bars.slice(-1 - window, -1);
  const mean = previous.reduce((sum, bar) => sum + clamp01(similarity(bar, current)), 0)
    / previous.length;
  return clamp01(1 - mean);
}
