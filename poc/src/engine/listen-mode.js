// Sound source mode for automatic form finding: a recording (default) or a live performance.
// Recording keeps the original thresholds. Live raises the harmonic share of bar similarity,
// lowers the energy/timbre share, and relaxes the repeat and AABA/blues gates.
// 자동 구조 찾기의 소리 환경: 음원(기본) 또는 라이브 연주.
// 음원은 기존 문턱을 그대로 쓴다. 라이브는 마디 유사도에서 화성 비중을 높이고 에너지/음색 비중을 낮추며
// 반복·AABA·블루스 문턱을 완화한다.

export const LISTEN_MODES = ["studio", "live"];
export const DEFAULT_LISTEN_MODE = "studio";
export const LISTEN_MODE_KEY = "barcount.listenMode";

/**
 * Returns a supported mode, or the recording mode for anything else.
 * 지원하는 모드면 그대로, 그 밖의 값이면 음원 모드를 돌려준다.
 */
export function pickListenMode(saved) {
  return LISTEN_MODES.includes(saved) ? saved : DEFAULT_LISTEN_MODE;
}

/**
 * Reads the saved choice. Storage can be blocked (for example in private browsing);
 * the page then uses the default without failing.
 * 저장한 선택을 읽는다. 시크릿 창처럼 저장소가 막혀도 기본값으로 동작한다.
 */
export function readListenMode(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    return pickListenMode(store?.getItem(LISTEN_MODE_KEY));
  } catch {
    return DEFAULT_LISTEN_MODE;
  }
}

/**
 * Saves the choice. A blocked storage is ignored because the mode still applies to this visit.
 * 선택을 저장한다. 저장소가 막혀 있으면 이번 방문에만 적용하고 넘어간다.
 */
export function saveListenMode(mode, storage) {
  try {
    (storage ?? globalThis.localStorage)?.setItem(LISTEN_MODE_KEY, pickListenMode(mode));
  } catch {
    // The choice still applies for this visit.
    // 이번 방문에는 선택이 그대로 적용된다.
  }
}
