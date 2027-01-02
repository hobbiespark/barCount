// Opt-in local tuning log for barCount. Off until the user turns it on in Settings.
// 켜야만 기록하는 barCount 조정용 로컬 기록. 설정에서 사용자가 켜기 전까지는 아무것도 기록하지 않는다.
//
// Privacy, copyright and size: every event holds only low-dimensional derived numbers (tempo, confidence,
// timings, level summary, correction deltas) that cannot be turned back into the music that was played.
// Audio samples, raw spectrogram/mel frames, waveform buffers, file paths and microphone or device names
// are never stored. The sanitizer below also drops any such key or free-text value before an event is kept,
// so one accidental field cannot leak audio or identify a device. A payload value is a number, a boolean,
// null or a short enum-like string; nothing else is stored.
// 프라이버시·저작권·용량: 모든 이벤트에는 재생한 음악으로 되돌릴 수 없는 저차원 파생 수치(템포, 신뢰도,
// 실행 시간, 음량 요약, 보정 차이)만 담는다. 오디오 표본, 스펙트로그램·멜 원본 프레임, 파형 버퍼,
// 파일 경로, 마이크·장치 이름은 절대 저장하지 않는다. 아래 정리 함수가 그런 키와 자유 문자열을
// 저장 전에 버리므로 실수로 들어간 필드 하나가 소리나 장치를 드러내지 못한다.
// payload 값은 숫자, 불리언, null, 짧은 enum 형태의 문자열만 허용한다.
//
// Events use the HobbiesPark telemetry envelope Schema v1 (hobbiesParkPlatform master strategy 5.5.3), ready to be
// posted later to https://hobbiespark.onrender.com/api/v1/telemetry without a change of shape. Stage 1 sends nothing.
// 이벤트는 HobbiesPark 텔레메트리 봉투 Schema v1(플랫폼 종합 전략 5.5.3)을 따르므로 나중에
// https://hobbiespark.onrender.com/api/v1/telemetry로 모양을 바꾸지 않고 보낼 수 있다. 1단계에서는 어디로도 보내지 않는다.

import { APP_VERSION } from "../version.js";

export const SCHEMA_VERSION = 1;
export const APP_ID = "barcount";
export const MAX_EVENTS = 2000;
// Stage 1 local storage keys (per-app prefix, as in the platform standard).
// 1단계 로컬 저장소 키(플랫폼 표준의 앱별 접두사).
export const ENABLED_KEY = "hp:telemetry:barcount:optin";
export const EVENTS_KEY = "hp:telemetry:barcount:v1";

// Fixed list of events the log accepts. Anything else is ignored.
// 기록이 받아들이는 이벤트 목록. 목록에 없는 이름은 버린다.
export const EVENTS = Object.freeze([
  "barcount.inference.summary",
  "barcount.clock.start",
  "barcount.clock.jump",
  "barcount.clock.octave_change",
  "barcount.clock.reset",
  "barcount.correction.one",
  "barcount.correction.swap",
  "barcount.correction.tempo_half",
  "barcount.correction.tempo_double",
  "barcount.correction.half_shift",
  "barcount.correction.form_start",
  "barcount.form.proposal",
  "barcount.form.auto_switch",
]);
const ALLOWED = new Set(EVENTS);

// Keys that could carry audio, a spectrum or a device identity are dropped before an event is stored.
// 소리, 스펙트럼, 장치 식별 정보가 될 수 있는 키는 저장 전에 버린다.
const BLOCKED_KEY = /^(samples?|audio.*|pcm|waveform|wave|buffer|spectrogram.*|mel.*|frames?|embedding.*|device.*|microphone.*|mic|label|title|path|url|text|note)$/i;
// Only short enum-like strings pass (for example "gpu", "phrase8", "gpu"). Free text is dropped.
// 짧은 enum 형태의 문자열만 통과한다(예: "gpu", "phrase8"). 자유 문자열은 버린다.
const ENUM_TEXT = /^[A-Za-z0-9_.:-]{1,24}$/;

/**
 * Keeps only derived, non-reversible values. Returns undefined for a value that must not be stored.
 * 파생된 비복원 값만 남긴다. 저장하면 안 되는 값은 undefined를 돌려준다.
 */
function cleanValue(value) {
  if (value === null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return ENUM_TEXT.test(value) ? value : undefined;
  // Objects, arrays, typed arrays and buffers are never stored.
  // 객체, 배열, 형식화 배열, 버퍼는 저장하지 않는다.
  return undefined;
}

/**
 * Shallow, strict payload check. Only primitive derived values with allowed keys are kept.
 * 얕고 엄격한 payload 검사. 허용된 키의 기본형 파생 값만 남긴다.
 */
export function sanitizePayload(payload) {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) return {};
  const out = {};
  for (const [key, value] of Object.entries(payload)) {
    if (BLOCKED_KEY.test(key)) continue;
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || (typeof value === "object" && value !== null)) continue;
    const clean = cleanValue(value);
    if (clean !== undefined) out[key] = clean;
  }
  return out;
}

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function defaultStorage() {
  try {
    const storage = globalThis.localStorage;
    // Touch it once: private browsing can expose the object but throw on use.
    // 한 번 써 본다. 시크릿 창에서는 객체는 있어도 사용할 때 오류가 날 수 있다.
    storage.getItem(ENABLED_KEY);
    return storage;
  } catch {
    return memoryStorage();
  }
}

export class TelemetryLog {
  /**
   * @param {{storage?: object, now?: () => number, maxEvents?: number, autoFlush?: boolean, flushDelayMs?: number}} options
   *   storage and now are injected in tests. storage와 now는 시험에서 바꿔 끼운다.
   */
  constructor(options = {}) {
    this.storage = options.storage ?? defaultStorage();
    this.now = options.now ?? (() => Date.now());
    this.maxEvents = options.maxEvents ?? MAX_EVENTS;
    this.autoFlush = options.autoFlush ?? true;
    this.flushDelayMs = options.flushDelayMs ?? 3000;
    this.enabledKey = options.enabledKey ?? ENABLED_KEY;
    this.eventsKey = options.eventsKey ?? EVENTS_KEY;
    this.timer = null;
    this.enabled = this.#readEnabled();
    this.events = this.#readEvents();
  }

  #readEnabled() {
    try {
      return this.storage?.getItem(this.enabledKey) === "1";
    } catch {
      return false;
    }
  }

  #readEvents() {
    try {
      const raw = this.storage?.getItem(this.eventsKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((e) => e && typeof e === "object" && typeof e.event === "string").slice(-this.maxEvents);
    } catch {
      return [];
    }
  }

  get count() {
    return this.events.length;
  }

  /**
   * Turns recording on or off. Turning it off stops new records; stored records stay until cleared.
   * 기록을 켜거나 끈다. 끄면 새 기록을 멈추고, 이미 저장된 기록은 지우기 전까지 남는다.
   */
  setEnabled(on) {
    this.enabled = !!on;
    try {
      if (this.enabled) this.storage?.setItem(this.enabledKey, "1");
      else this.storage?.removeItem(this.enabledKey);
    } catch {
      // Storage can be blocked. The toggle still works for this visit.
      // 저장소가 막혀도 이번 방문 동안에는 켜고 끌 수 있다.
    }
    return this.enabled;
  }

  /**
   * Records one event. Returns null when recording is off or the event name is not in the list.
   * 이벤트 하나를 기록한다. 기록이 꺼져 있거나 목록에 없는 이름이면 null을 돌려준다.
   */
  record(event, payload = {}) {
    if (!this.enabled || !ALLOWED.has(event)) return null;
    const ts = new Date(this.now()).toISOString().replace(/\.\d{3}Z$/, "Z");
    const envelope = {
      schemaVersion: SCHEMA_VERSION,
      app: APP_ID,
      app_version: APP_VERSION,
      ts,
      event,
      payload: sanitizePayload(payload),
    };
    this.events.push(envelope);
    // Ring buffer: the oldest event goes first.
    // 링 버퍼: 가장 오래된 기록부터 덮어쓴다.
    if (this.events.length > this.maxEvents) this.events.splice(0, this.events.length - this.maxEvents);
    this.#scheduleFlush();
    return envelope;
  }

  /**
   * What the JSON download contains: the envelope fields plus the list of events in the same envelope shape.
   * JSON 내려받기에 담기는 내용: 봉투 정보와 같은 모양의 이벤트 목록.
   */
  exportData() {
    return {
      schemaVersion: SCHEMA_VERSION,
      app: APP_ID,
      exportedAt: new Date(this.now()).toISOString().replace(/\.\d{3}Z$/, "Z"),
      count: this.events.length,
      events: this.events.map((e) => ({ ...e })),
    };
  }

  toJSON() {
    return JSON.stringify(this.exportData(), null, 2);
  }

  /**
   * Deletes every stored event from memory and storage. The on/off choice is kept.
   * 메모리와 저장소의 모든 기록을 지운다. 켜기/끄기 선택은 유지한다.
   */
  clear() {
    this.events = [];
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.#persist();
  }

  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.#persist();
  }

  #persist() {
    try {
      if (!this.storage) return;
      if (this.events.length) this.storage.setItem(this.eventsKey, JSON.stringify(this.events));
      else this.storage.removeItem(this.eventsKey);
    } catch {
      // Storage can be full or blocked. Recording continues in memory.
      // 저장소가 가득 차거나 막혀도 메모리 기록은 이어진다.
    }
  }

  #scheduleFlush() {
    if (!this.autoFlush || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.#persist();
    }, this.flushDelayMs);
    // Do not keep a test runner or a background page alive for a pending flush.
    // 시험 실행기나 백그라운드 페이지가 저장 대기 때문에 남지 않게 한다.
    this.timer?.unref?.();
  }
}
