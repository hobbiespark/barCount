// Whether the automatic form finder may switch the song form by itself at a section boundary.
// On by default (BC-03 decision, 2027-01-02): a candidate with confidence 0.80 or higher applies
// at the boundary. When the user turns it off, a candidate waits for the user's accept.
// 자동 구조 찾기가 구간 경계에서 구조를 스스로 바꿔도 되는지 여부.
// 기본은 켜짐(BC-03 결정, 2027-01-02): 신뢰도 0.80 이상 후보를 경계에서 적용한다.
// 사용자가 끄면 후보는 사용자가 수락할 때까지 기다린다.

export const AUTO_SWITCH_KEY = "barcount.autoSwitch";
export const DEFAULT_AUTO_SWITCH = true;

/**
 * Returns whether automatic switching is allowed. Only an explicit off value turns it off;
 * an empty or unknown value keeps the default (on).
 * 자동 전환 허용 여부. 명시적인 끔 값일 때만 끄고, 비었거나 모르는 값이면 기본값(켜짐)을 쓴다.
 */
export function pickAutoSwitch(saved) {
  if (saved === "off" || saved === "false" || saved === false) return false;
  return DEFAULT_AUTO_SWITCH;
}

/**
 * Reads the saved choice. Storage can be blocked (for example in private browsing);
 * the page then uses the default without failing.
 * 저장한 선택을 읽는다. 시크릿 창처럼 저장소가 막혀도 기본값으로 동작한다.
 */
export function readAutoSwitch(storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    const saved = store?.getItem(AUTO_SWITCH_KEY);
    return saved == null ? DEFAULT_AUTO_SWITCH : pickAutoSwitch(saved);
  } catch {
    return DEFAULT_AUTO_SWITCH;
  }
}

/**
 * Saves the choice. A blocked storage is ignored because the choice still applies to this visit.
 * 선택을 저장한다. 저장소가 막혀 있으면 이번 방문에만 적용하고 넘어간다.
 */
export function saveAutoSwitch(enabled, storage) {
  try {
    (storage ?? globalThis.localStorage)?.setItem(AUTO_SWITCH_KEY, enabled ? "on" : "off");
  } catch {
    // The choice still applies for this visit.
    // 이번 방문에는 선택이 그대로 적용된다.
  }
}
