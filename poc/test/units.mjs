// Unit tests for the engine and the opt-in tuning log. Runs in Node 18+ without a browser or the model.
// Usage: node poc/test/units.mjs   (or: cd poc && npm test)
// 브라우저나 모델 없이 Node 18 이상에서 엔진과 옵트인 조정 기록을 시험한다.
// 사용법: node poc/test/units.mjs   (또는: cd poc && npm test)

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  BeatClock,
  MIN_CONFIDENCE,
  AGREE_TO_JUMP,
  AGREE_TO_CHANGE_OCTAVE,
  SETTLE_AFTER,
  FAST_CONFIDENCE,
  AGREE_TO_JUMP_FAST,
  AGREE_TO_CHANGE_OCTAVE_FAST,
} from "../src/engine/clock.js";
import { Tracker, DEFAULTS } from "../src/engine/tracker.js";
import { AUTO_FORM, DEFAULT_FORM_CHOICE, FORMS, danceCount, locate, pickFormChoice } from "../src/engine/form.js";
import { BLUETOOTH_OFFSET_MS, compensateTap, isDuplicateTap, SPEAKER_OFFSET_MS } from "../src/engine/phase-compensator.js";
import { FPS, HOP, MelBank, RollingSpectrogram, SAMPLE_RATE, N_MELS } from "../src/engine/spectrogram.js";
import { FormBarFeatures, FormFrameFeatures } from "../src/engine/form-features.js";
import { PhraseEstimator, PROFILES, barSimilarity } from "../src/engine/form-estimator.js";
import { LISTEN_MODES, LISTEN_MODE_KEY, pickListenMode, readListenMode, saveListenMode } from "../src/engine/listen-mode.js";
import { AUTO_SWITCH_KEY, DEFAULT_AUTO_SWITCH, pickAutoSwitch, readAutoSwitch, saveAutoSwitch } from "../src/engine/auto-switch.js";
import { shouldAutoApply } from "../src/engine/boundary.js";
import { synthSwing } from "./swing-synth.js";
import {
  TelemetryLog,
  EVENTS,
  MAX_EVENTS,
  SCHEMA_VERSION,
  APP_ID,
  ENABLED_KEY,
  EVENTS_KEY,
  sanitizePayload,
} from "../src/telemetry/logger.js";
import { clockError, correctionDelta } from "../src/telemetry/labels.js";
import { APP_VERSION } from "../src/version.js";
import en from "../src/ui/i18n/en.js";
import ko from "../src/ui/i18n/ko.js";

const here = dirname(fileURLToPath(import.meta.url));
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// --- Clock helpers ---
// --- 박 시계 도우미 ---

const est = (time, period, confidence = 0.9, beats = []) => ({ time, period, confidence, beats });

function startedClock(options = {}) {
  const clock = new BeatClock(options);
  // Two agreeing estimates start the count at 10.5 s with a 0.5 s beat.
  // 일치하는 추정 두 번으로 10.5초에서 0.5초 박으로 카운트를 시작한다.
  clock.update(est(10.0, 0.5), 10.5);
  clock.update(est(10.5, 0.5), 11.0);
  assert.equal(clock.running, true, "clock should start after 2 agreeing estimates");
  return clock;
}

function feedMatch(clock, time, confidence = 0.9) {
  clock.update(est(time, clock.period, confidence), time + 0.5);
}

function settle(clock, start = 11.0) {
  for (let i = 0; i < SETTLE_AFTER; i++) feedMatch(clock, start + i * clock.period);
  assert.equal(clock.settled, true, "clock should settle after consecutive matches");
}

// Same tempo, beats shifted by half a beat: disagrees with the clock.
// 같은 템포인데 박이 반 박 밀렸다: 시계와 어긋난다.
function shifted(time, confidence = 0.9) {
  return est(time + 0.25, 0.5, confidence);
}

// --- Clock: adaptive agreement gates ---
// --- 박 시계: 적응형 합의 기준 ---

test("Defaults keep the 10 s window, 4 s minimum and 0.5 s interval", () => {
  assert.equal(DEFAULTS.windowSeconds, 10);
  assert.equal(DEFAULTS.minSeconds, 4);
  assert.equal(DEFAULTS.intervalSeconds, 0.5);
  assert.equal(DEFAULTS.fastIntervalSeconds, 0.25);
});

test("Constant check: conservative gates stay 4 and 12, high-confidence guard is 0.72", () => {
  assert.equal(MIN_CONFIDENCE, 0.55);
  assert.equal(AGREE_TO_JUMP, 4);
  assert.equal(AGREE_TO_CHANGE_OCTAVE, 12);
  assert.equal(AGREE_TO_JUMP_FAST, 2);
  assert.equal(AGREE_TO_CHANGE_OCTAVE_FAST, 6);
  assert.equal(FAST_CONFIDENCE, 0.72);
  assert.equal(SETTLE_AFTER, 6);
});

test("Before settling, high-confidence disagreements still need 4 votes", () => {
  const clock = startedClock();
  // 3 matching estimates: not settled yet (needs 6).
  // 3번 일치: 아직 안정화 전(6번 필요).
  feedMatch(clock, 11.0);
  feedMatch(clock, 11.5);
  feedMatch(clock, 12.0);
  assert.equal(clock.settled, false);
  clock.drainEvents();
  clock.update(shifted(12.5), 13.0);
  clock.update(shifted(13.0), 13.5);
  assert.equal(clock.drainEvents().some((e) => e.event === "barcount.clock.jump"), false, "2 votes must not move an unsettled clock");
  clock.update(shifted(13.5), 14.0);
  assert.equal(clock.drainEvents().some((e) => e.event === "barcount.clock.jump"), false, "3 votes must not move an unsettled clock");
  clock.update(shifted(14.0), 14.5);
  assert.equal(clock.drainEvents().some((e) => e.event === "barcount.clock.jump"), true, "4 votes move the clock");
});

test("After settling, high-confidence disagreements move the clock in 2 votes", () => {
  const clock = startedClock();
  settle(clock);
  clock.drainEvents();
  clock.update(shifted(15.0), 15.5);
  assert.equal(clock.settled, true, "a pending disagreement keeps the settled latch");
  assert.equal(clock.drainEvents().some((e) => e.event === "barcount.clock.jump"), false, "1 vote must not jump");
  clock.update(shifted(15.5), 16.0);
  assert.equal(clock.anchorTime, 15.75, "2 high-confidence votes jump to the new beat");
  const jump = clock.drainEvents().find((e) => e.event === "barcount.clock.jump");
  assert.ok(jump, "a jump event is reported");
  assert.equal(jump.payload.fromBpm, 120);
  assert.equal(jump.payload.bpm, 120);
  assert.equal(jump.payload.barLocked, false);
});

test("After settling, low-confidence disagreements keep the 4-vote gate", () => {
  const clock = startedClock();
  settle(clock);
  const anchor = clock.anchorTime;
  const low = 0.65; // above MIN_CONFIDENCE 0.55, below FAST_CONFIDENCE 0.72
  clock.update(shifted(15.0, low), 15.5);
  clock.update(shifted(15.5, low), 16.0);
  assert.equal(clock.anchorTime, anchor, "2 low-confidence votes must not jump");
  clock.update(shifted(16.0, low), 16.5);
  assert.equal(clock.anchorTime, anchor, "3 low-confidence votes must not jump");
  clock.update(shifted(16.5, low), 17.0);
  assert.notEqual(clock.anchorTime, anchor, "4 low-confidence votes jump");
});

test("A mixed run (one low-confidence vote) keeps the conservative gate", () => {
  const clock = startedClock();
  settle(clock);
  const anchor = clock.anchorTime;
  clock.update(shifted(15.0, 0.9), 15.5);
  clock.update(shifted(15.5, 0.65), 16.0);
  assert.equal(clock.anchorTime, anchor, "low-confidence vote in the run blocks the short gate");
  clock.update(shifted(16.0, 0.9), 16.5);
  assert.equal(clock.anchorTime, anchor, "3 votes still not enough");
  clock.update(shifted(16.5, 0.9), 17.0);
  assert.notEqual(clock.anchorTime, anchor, "4 votes jump");
});

test("adaptive=false keeps the conservative gates even after settling", () => {
  const clock = startedClock({ adaptive: false });
  settle(clock);
  const anchor = clock.anchorTime;
  clock.update(shifted(15.0), 15.5);
  clock.update(shifted(15.5), 16.0);
  assert.equal(clock.anchorTime, anchor, "2 votes must not jump when adaptive is off");
  clock.update(shifted(16.0), 16.5);
  clock.update(shifted(16.5), 17.0);
  assert.notEqual(clock.anchorTime, anchor, "4 votes jump");
});

test("Octave change: 6 high-confidence votes after settling instead of 12", () => {
  const clock = startedClock();
  settle(clock);
  clock.drainEvents();
  // The model reads half tempo (1.0 s) on the same beat positions.
  // 모델이 같은 박 자리에서 절반 템포(1.0초)로 읽는다.
  for (let i = 0; i < 5; i++) clock.update(est(14.0 + i * 0.5, 1.0, 0.9), 14.5 + i * 0.5);
  assert.equal(clock.period, 0.5, "5 votes must not change the octave");
  clock.update(est(16.5, 1.0, 0.9), 17.0);
  assert.equal(clock.period, 1.0, "6 high-confidence votes halve the count");
  const change = clock.drainEvents().find((e) => e.event === "barcount.clock.octave_change");
  assert.ok(change, "an octave_change event is reported");
  assert.equal(change.payload.factor, 0.5);
  assert.equal(change.payload.fromBpm, 120);
  assert.equal(change.payload.bpm, 60);
  assert.equal(clock.settled, false, "an octave change settles again from zero");
});

test("Octave change: low confidence still needs the full 12 votes", () => {
  const clock = startedClock();
  settle(clock);
  for (let i = 0; i < AGREE_TO_CHANGE_OCTAVE - 1; i++) clock.update(est(14.0, 1.0, 0.65), 14.5 + i * 0.1);
  assert.equal(clock.period, 0.5, "11 low-confidence votes must not change the octave");
  clock.update(est(14.0, 1.0, 0.65), 16.0);
  assert.equal(clock.period, 1.0, "12 votes change the octave");
});

test("User locks: tempoLocked blocks automatic octave changes even when settled", () => {
  const clock = startedClock();
  settle(clock);
  clock.scaleTempo(2, 11.0); // user presses ×2: period 0.5 -> 0.25, tempo locked
  assert.equal(clock.tempoLocked, true);
  assert.equal(clock.period, 0.25);
  clock.drainEvents();
  // Half-tempo estimates now sit one octave above the locked tempo (0.5 s vs 0.25 s).
  // 절반 템포 추정은 잠긴 템포(0.25초)보다 한 옥타브 위(0.5초)에 있다.
  for (let i = 0; i < 12; i++) clock.update(est(12.0, 0.5, 0.9), 12.5 + i * 0.1);
  assert.equal(clock.period, 0.25, "locked tempo must not change");
  assert.equal(clock.tempoLocked, true);
  assert.equal(clock.drainEvents().some((e) => e.event === "barcount.clock.octave_change"), false);
});

test("User locks: barLocked keeps the beat position across a fast jump", () => {
  const sequence = (lock) => {
    const clock = startedClock();
    settle(clock);
    if (lock) {
      // The user marks the beat at 13.5 s as beat 1.
      // 사용자가 13.5초의 박을 첫 박으로 정한다.
      assert.equal(clock.markOne(13.5, false), true);
      assert.equal(clock.barLocked, true);
    }
    clock.drainEvents();
    clock.update(shifted(15.0), 15.5);
    clock.update(shifted(15.5), 16.0);
    assert.equal(clock.drainEvents().some((e) => e.event === "barcount.clock.jump"), true, "jumped");
    return clock;
  };
  const locked = sequence(true);
  assert.equal(locked.barLocked, true, "beat 1 lock stays after the jump");
  // Locked: the count continues from the old beat position (4.5 -> beat 2).
  // Unlocked: beat 1 is re-derived from downbeat evidence (0 -> beat 1).
  // 잠김: 예전 박 자리에서 이어 센다(4.5 -> 2박). 잠금 없음: 첫 박을 증거에서 다시 정한다(0 -> 1박).
  assert.equal(locked.countAt(15.75).beat, 2);
  assert.equal(sequence(false).countAt(15.75).beat, 1);
});

test("Reset clears the settled latch and reports why the run ended", () => {
  const clock = startedClock();
  settle(clock);
  clock.drainEvents();
  clock.reset("silence");
  assert.equal(clock.settled, false);
  assert.equal(clock.running, false);
  const reset = clock.drainEvents().find((e) => e.event === "barcount.clock.reset");
  assert.equal(reset?.payload.reason, "silence");
  assert.equal(reset?.payload.bpm, 120);
});

test("A tempo change emits reset then start", () => {
  const clock = startedClock();
  settle(clock);
  clock.drainEvents();
  clock.update(est(20.0, 0.8, 0.9), 20.5);
  clock.update(est(20.0, 0.8, 0.9), 21.0);
  const events = clock.drainEvents().map((e) => e.event);
  assert.deepEqual(events, ["barcount.clock.reset", "barcount.clock.start"]);
  assert.equal(clock.period, 0.8);
});

test("Start event matches the count start", () => {
  const clock = new BeatClock();
  clock.update(est(10.0, 0.5, 0.9), 10.5);
  clock.update(est(10.5, 0.5, 0.9), 11.0);
  const start = clock.drainEvents().find((e) => e.event === "barcount.clock.start");
  assert.equal(start?.payload.bpm, 120);
  assert.equal(start?.payload.period, 0.5);
});

// --- Tracker: adaptive cadence ---
// --- 추적기: 적응형 추론 간격 ---

const MEL_WEIGHTS = new Float32Array(513 * N_MELS);

function fakeModel(getDelayMs) {
  return async (data, frames) => {
    const beat = new Float32Array(frames);
    const downbeat = new Float32Array(frames);
    // Clear beat peaks every 0.5 s (25 frames) so estimateBeat finds a steady 120 BPM.
    // 0.5초(25프레임)마다 뚜렷한 박 봉우리를 넣어 estimateBeat가 안정된 120 BPM을 찾게 한다.
    for (let i = 12; i < frames; i += 25) beat[i] = 4;
    for (let i = 12; i < frames; i += 100) downbeat[i] = 3;
    const until = performance.now() + getDelayMs();
    while (performance.now() < until);
    return { beat, downbeat };
  };
}

const TRACKER_OPTIONS = {
  steadyRuns: 3,
  fastModelMs: 5,
  modelTimeWindow: 3,
  intervalSeconds: 0.5,
  fastIntervalSeconds: 0.25,
  windowSeconds: 10,
  minSeconds: 4,
};

function sine(seconds, amplitude = 0.08) {
  const out = new Float32Array(Math.floor(seconds * SAMPLE_RATE));
  for (let i = 0; i < out.length; i++) out[i] = amplitude * Math.sin((2 * Math.PI * 220 * i) / SAMPLE_RATE);
  return out;
}

async function simulate(tracker, buffer, chunk = 1024) {
  const results = [];
  for (let start = 0; start + chunk <= buffer.length; start += chunk) {
    tracker.push(buffer.subarray(start, start + chunk));
    while (tracker.due) results.push(await tracker.analyze());
  }
  return results;
}

test("Tracker: stays at 0.5 s before steady runs, then switches to 0.25 s on a fast device", async () => {
  let delay = 1;
  const tracker = new Tracker(MEL_WEIGHTS, fakeModel(() => delay), TRACKER_OPTIONS);
  const results = await simulate(tracker, sine(7));
  assert.ok(results.length >= 6, `expected several analyses, got ${results.length}`);
  assert.equal(results[0].estimate?.confidence >= 0.55, true, "fake model should yield a usable estimate");
  assert.equal(results[0].intervalSeconds, 0.5, "first normal inference keeps 0.5 s");
  assert.equal(results[1].intervalSeconds, 0.5, "second normal inference keeps 0.5 s");
  assert.equal(results[2].intervalSeconds, 0.25, "third normal inference switches to 0.25 s");
  assert.equal(results[2].accelerated, true);
  assert.equal(results[2].intervalSeconds, 0.25);
  assert.equal(tracker.intervalSeconds, 0.25);
  // The cadence really is faster: 3 s of audio at 0.25 s adds more analyses than at 0.5 s.
  // 실제로 빨라졌는지 확인: 0.25초 간격이면 같은 구간에서 분석 횟수가 늘어난다.
  assert.ok(results.length >= 8, "accelerated run should analyse more often");
});

test("Tracker: a slow device stays at the regular interval", async () => {
  const tracker = new Tracker(MEL_WEIGHTS, fakeModel(() => 15), TRACKER_OPTIONS);
  const results = await simulate(tracker, sine(8));
  assert.ok(results.length >= 6);
  for (const r of results) {
    assert.equal(r.intervalSeconds, 0.5, "slow model run keeps 0.5 s");
    assert.equal(r.accelerated, false);
  }
});

test("Tracker: falls back to 0.5 s when the model becomes slow again", async () => {
  let delay = 1;
  const tracker = new Tracker(MEL_WEIGHTS, fakeModel(() => delay), TRACKER_OPTIONS);
  const fast = await simulate(tracker, sine(7));
  assert.equal(tracker.intervalSeconds, 0.25, "should be fast after the first stretch");
  delay = 15;
  const slow = await simulate(tracker, sine(4));
  assert.ok(slow.length >= 4, "slow analyses happened");
  // Median of the last 3 runs: [1,1,15] -> 1 (fast), [1,15,15] -> 15 (back to 0.5 s).
  // 최근 3번의 중앙값: [1,1,15] -> 1(빠름), [1,15,15] -> 15(0.5초로 복귀).
  assert.equal(slow[0].intervalSeconds, 0.25, "one slow run does not flip the cadence");
  assert.equal(slow[1].intervalSeconds, 0.5, "two slow runs in the window flip the cadence back");
  assert.equal(tracker.intervalSeconds, 0.5);
  assert.ok(fast.some((r) => r.accelerated), "the first stretch was accelerated");
});

test("Tracker: an unusable estimate resets the steady run count", async () => {
  let usable = true;
  const tracker = new Tracker(
    MEL_WEIGHTS,
    async (data, frames) => {
      const beat = new Float32Array(frames);
      const downbeat = new Float32Array(frames);
      if (usable) {
        for (let i = 12; i < frames; i += 25) beat[i] = 4;
        for (let i = 12; i < frames; i += 100) downbeat[i] = 3;
      }
      return { beat, downbeat };
    },
    TRACKER_OPTIONS,
  );
  // 4 s + 0.5 s: first analysis (steady 1), then make the model output unusable.
  // 4초 뒤 첫 분석(안정화 1), 이어서 쓸 수 없는 출력으로 바꾼다.
  const first = await simulate(tracker, sine(4.2));
  assert.equal(first.length, 1);
  assert.equal(tracker.steady, 1);
  usable = false;
  const none = await simulate(tracker, sine(1.2));
  assert.ok(none.length >= 1);
  assert.equal(none[0].estimate, null);
  assert.equal(tracker.intervalSeconds, 0.5);
  assert.equal(tracker.steady, 0, "an empty estimate breaks the steady run");
  usable = true;
  const again = await simulate(tracker, sine(2.0));
  assert.ok(again.length >= 3);
  assert.equal(again[0].accelerated, false, "first new steady run keeps 0.5 s");
  assert.equal(again[1].accelerated, false, "second new steady run keeps 0.5 s");
  assert.equal(again[2].accelerated, true, "third new steady run accelerates again");
  assert.equal(tracker.intervalSeconds, 0.25);
});

test("Tracker: silence returns to the regular cadence", async () => {
  const tracker = new Tracker(MEL_WEIGHTS, fakeModel(() => 1), TRACKER_OPTIONS);
  await simulate(tracker, sine(7));
  assert.equal(tracker.intervalSeconds, 0.25);
  // The loudness check looks at the last 3 s, so the first quiet analyses still see the music.
  // 음량 검사는 최근 3초를 보므로, 조용해진 직후 몇 번은 아직 음악이 보인다.
  const quiet = await simulate(tracker, new Float32Array(Math.floor(4.5 * SAMPLE_RATE)));
  const silent = quiet.find((r) => r.silent);
  assert.ok(silent, "silence is reported after 3 s without sound");
  assert.equal(silent.intervalSeconds, 0.5);
  assert.equal(silent.accelerated, false);
  assert.equal(tracker.steady, 0);
  assert.equal(tracker.intervalSeconds, 0.5);
});

test("Tracker: reset returns to the regular cadence and clears the steady count", async () => {
  const tracker = new Tracker(MEL_WEIGHTS, fakeModel(() => 1), TRACKER_OPTIONS);
  await simulate(tracker, sine(7));
  assert.equal(tracker.intervalSeconds, 0.25);
  tracker.reset(123456);
  assert.equal(tracker.intervalSeconds, 0.5);
  assert.equal(tracker.steady, 0);
  assert.equal(tracker.accelerated, false);
});

test("Tracker: adaptive=false never speeds up", async () => {
  const tracker = new Tracker(MEL_WEIGHTS, fakeModel(() => 1), { ...TRACKER_OPTIONS, adaptive: false });
  const results = await simulate(tracker, sine(7));
  assert.ok(results.length >= 6);
  assert.equal(results.every((r) => r.intervalSeconds === 0.5 && !r.accelerated), true);
});

// --- Opt-in tuning log ---
// --- 옵트인 조정 기록 ---

function fakeStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const FIXED_NOW = Date.parse("2026-12-30T09:00:00.000Z");

test("Telemetry: off by default and records nothing", () => {
  const storage = fakeStorage();
  const log = new TelemetryLog({ storage, now: () => FIXED_NOW, autoFlush: false });
  assert.equal(log.enabled, false);
  assert.equal(log.record("barcount.inference.summary", { bpm: 120 }), null);
  assert.equal(log.count, 0);
  assert.equal(storage.map.size, 0, "nothing is written while off");
  log.flush();
  assert.equal(storage.map.size, 0);
});

test("Telemetry: records the Schema v1 envelope only when on and persists it", () => {
  const storage = fakeStorage();
  const log = new TelemetryLog({ storage, now: () => FIXED_NOW, autoFlush: false });
  log.setEnabled(true);
  assert.equal(storage.getItem(ENABLED_KEY), "1");
  const event = log.record("barcount.inference.summary", { bpm: 168.4, confidence: 0.91, intervalSeconds: 0.25 });
  assert.deepEqual(event, {
    schemaVersion: SCHEMA_VERSION,
    app: APP_ID,
    app_version: APP_VERSION,
    ts: "2026-12-30T09:00:00Z",
    event: "barcount.inference.summary",
    payload: { bpm: 168.4, confidence: 0.91, intervalSeconds: 0.25 },
  });
  log.flush();
  assert.equal(JSON.parse(storage.getItem(EVENTS_KEY)).length, 1);
  // A new visit loads the choice and the stored events.
  // 다시 열면 선택과 저장된 기록을 불러온다.
  const again = new TelemetryLog({ storage, now: () => FIXED_NOW, autoFlush: false });
  assert.equal(again.enabled, true);
  assert.equal(again.count, 1);
  assert.equal(again.events[0].event, "barcount.inference.summary");
  // Turning it off stops new records but keeps the stored ones until cleared.
  // 끄면 새 기록만 멈추고 기존 기록은 지우기 전까지 남는다.
  again.setEnabled(false);
  assert.equal(again.record("barcount.clock.start", {}), null);
  assert.equal(again.count, 1);
  assert.equal(storage.getItem(ENABLED_KEY), null);
});

test("Telemetry: unknown event names are ignored", () => {
  const log = new TelemetryLog({ storage: fakeStorage(), now: () => FIXED_NOW, autoFlush: false });
  log.setEnabled(true);
  assert.equal(log.record("barcount.unknown.event", { bpm: 120 }), null);
  for (const name of EVENTS) assert.ok(log.record(name, {}), `${name} should be accepted`);
  assert.equal(log.count, EVENTS.length);
});

test("Telemetry: ring buffer keeps the newest events and stays at the cap", () => {
  const log = new TelemetryLog({ storage: fakeStorage(), now: () => FIXED_NOW, autoFlush: false, maxEvents: 5 });
  log.setEnabled(true);
  for (let i = 1; i <= 8; i++) log.record("barcount.correction.one", { estimatedBeat: i });
  assert.equal(log.count, 5);
  assert.deepEqual(
    log.events.map((e) => e.payload.estimatedBeat),
    [4, 5, 6, 7, 8],
  );
  assert.equal(MAX_EVENTS, 2000, "default cap is 2,000 events");
});

test("Telemetry: JSON export has the batch envelope and valid events", () => {
  const storage = fakeStorage();
  const log = new TelemetryLog({ storage, now: () => FIXED_NOW, autoFlush: false });
  log.setEnabled(true);
  log.record("barcount.correction.one", { kind: "firstBeat", estimatedBeat: 3, correctedBeat: 1, deltaBeats: -2, deltaMs: -1000 });
  log.record("barcount.clock.jump", { fromBpm: 120, bpm: 120, period: 0.5, confidence: 0.9, barLocked: false });
  const exported = log.exportData();
  assert.deepEqual(Object.keys(exported), ["schemaVersion", "app", "exportedAt", "count", "events"]);
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.app, "barcount");
  assert.equal(exported.count, 2);
  const parsed = JSON.parse(log.toJSON());
  assert.equal(parsed.events.length, 2);
  for (const e of parsed.events) {
    assert.deepEqual(Object.keys(e), ["schemaVersion", "app", "app_version", "ts", "event", "payload"]);
    assert.equal(e.schemaVersion, 1);
    assert.equal(e.app, "barcount");
    assert.equal(e.app_version, APP_VERSION);
    assert.match(e.ts, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
    assert.ok(EVENTS.includes(e.event));
  }
});

test("Telemetry: clear deletes stored events and storage, keeping the on/off choice", () => {
  const storage = fakeStorage();
  const log = new TelemetryLog({ storage, now: () => FIXED_NOW, autoFlush: false });
  log.setEnabled(true);
  log.record("barcount.clock.start", { bpm: 120 });
  log.flush();
  assert.equal(JSON.parse(storage.getItem(EVENTS_KEY)).length, 1);
  log.clear();
  assert.equal(log.count, 0);
  assert.equal(storage.getItem(EVENTS_KEY), null);
  assert.equal(storage.getItem(ENABLED_KEY), "1", "the consent choice stays on");
  assert.deepEqual(log.exportData().events, []);
});

test("Telemetry: audio, spectrogram, device and free-text fields are never stored", () => {
  const payload = sanitizePayload({
    bpm: 120,
    samples: new Float32Array([0.1, 0.2]),
    audio: "data",
    audioBuffer: [1, 2, 3],
    pcm: [0],
    waveform: [0],
    spectrogram: [[0.1]],
    melFrames: [[0.1]],
    buffer: "x",
    deviceLabel: "John's AirPods",
    microphone: "Built-in microphone",
    note: "my secret song title",
    title: "Some Song",
    nested: { bpm: 120 },
    unknownLongText: "some sentence that would identify someone",
    confidence: 0.8,
    silent: false,
    engine: "gpu",
    form: "phrase8",
  });
  assert.deepEqual(payload, { bpm: 120, confidence: 0.8, silent: false, engine: "gpu", form: "phrase8" });
  // A real recorded event carries no audio keys anywhere in its JSON.
  // 실제 기록 이벤트의 JSON 어디에도 소리 관련 키가 없어야 한다.
  const log = new TelemetryLog({ storage: fakeStorage(), now: () => FIXED_NOW, autoFlush: false });
  log.setEnabled(true);
  const e = log.record("barcount.inference.summary", {
    bpm: 120,
    period: 0.5,
    confidence: 0.9,
    barClarity: 0.4,
    octaveRatio: 1,
    rmsSummary: 0.0812,
    silent: false,
    errorSec: 0.01,
    modelMs: 168,
    intervalSeconds: 0.25,
    engine: "gpu",
    form: "phrase8",
    samples: new Float32Array(4),
    spectrogram: [[0.1]],
  });
  const json = JSON.stringify(e).toLowerCase();
  for (const banned of ["samples", "spectrogram", "audio", "pcm", "waveform", "mel", "device", "microphone"]) {
    assert.equal(json.includes(`"${banned}`), false, `payload must not contain ${banned}`);
  }
  assert.equal(e.payload.samples, undefined);
  assert.equal(e.payload.rmsSummary, 0.0812);
});

// --- Evidence for beat 1 ---
// --- 첫 박의 근거 ---

/** Feeds a clock for `seconds` with beat 1 on `first` (0-3) and returns its evidence. / 첫 박 자리를 first로 두고 근거를 돌려준다 */
function feedDownbeats(clock, interval, from, to, first) {
  for (let now = from; now <= to + 1e-9; now += interval) {
    const last = Math.floor(now / 0.5);
    const beats = Array.from({ length: 16 }, (_, i) => last - i).map((index) => ({
      time: index * 0.5,
      downbeat: (((index - first) % 4) + 4) % 4 === 0 ? 1 : 0,
    }));
    clock.update({ time: last * 0.5, period: 0.5, confidence: 0.9, beats }, now);
  }
  return [...clock.evidence];
}

test("Beat 1: the fast interval remembers the same length of music as the regular one", () => {
  const regular = feedDownbeats(new BeatClock(), 0.5, 10, 30, 0);
  const fast = feedDownbeats(new BeatClock(), 0.25, 10, 30, 0);
  const total = (values) => values.reduce((sum, v) => sum + v, 0);
  assert.ok(Math.abs(total(fast) / total(regular) - 1) < 0.06, `${total(fast)} vs ${total(regular)}`);
});

test("Beat 1: old evidence fades at the same speed at both intervals", () => {
  const left = (interval) => {
    const clock = new BeatClock();
    const before = Math.max(...feedDownbeats(clock, interval, 10, 30, 0));
    for (let now = 30 + interval; now <= 32 + 1e-9; now += interval) {
      clock.update({ time: Math.floor(now / 0.5) * 0.5, period: 0.5, confidence: 0.9, beats: [] }, now);
    }
    return Math.max(...clock.evidence) / before;
  };
  assert.ok(Math.abs(left(0.5) - 0.85 ** 4) < 1e-6, `${left(0.5)}`);
  assert.ok(Math.abs(left(0.25) - 0.85 ** 4) < 1e-6, `${left(0.25)}`);
});

// --- Correction labels ---
// --- 보정 라벨 ---

const countState = (clock, time) => {
  const { bar, beat } = clock.countAt(time);
  return { bpm: clock.bpm, period: clock.period, bar, beat, halfShift: clock.halfShift };
};
const runningClock = () => {
  const clock = new BeatClock();
  Object.assign(clock, { running: true, period: 0.5, anchorTime: 0, anchorIndex: 0, barStart: 0 });
  return clock;
};

test("Labels: marking beat 1 late in a song gives a beat delta, not the bar renumbering", () => {
  const clock = runningClock();
  const time = 75.05;
  const before = countState(clock, time);
  clock.markOne(time, false);
  const label = correctionDelta("firstBeat", before, countState(clock, time));
  assert.equal(before.beat, 3);
  assert.equal(label.estimatedBar, 37);
  assert.equal(label.correctedBar, 0);
  assert.equal(label.correctedBeat, 1);
  assert.equal(label.deltaBeats, -2);
  assert.equal(label.deltaMs, -1000);
});

test("Labels: the beat delta always stays between -2 and 1", () => {
  const state = (beat) => ({ bpm: 120, period: 0.5, bar: 0, beat, halfShift: false });
  for (let from = 1; from <= 4; from++)
    for (let to = 1; to <= 4; to++) {
      const { deltaBeats } = correctionDelta("firstBeat", state(from), state(to));
      assert.ok(deltaBeats >= -2 && deltaBeats <= 1, `${from}->${to}: ${deltaBeats}`);
      assert.equal(Math.abs(from + deltaBeats - to) % 4, 0);
    }
});

test("Labels: a tempo change has a bpm delta and no beat delta", () => {
  const clock = runningClock();
  const before = countState(clock, 1.6);
  clock.scaleTempo(2, 1.6);
  const label = correctionDelta("tempo", before, countState(clock, 1.6));
  assert.equal(label.deltaBpm, 120);
  assert.equal(label.deltaBeats, null);
  assert.equal(label.deltaMs, null);
});

test("Labels: a refused tempo change or a stopped clock is not a label", () => {
  const clock = runningClock();
  clock.period = 0.25;
  const before = countState(clock, 1);
  clock.scaleTempo(2, 1); // 480 BPM is out of range / 범위를 벗어난다
  assert.equal(correctionDelta("tempo", before, countState(clock, 1)), null);
  assert.equal(correctionDelta("firstBeat", { bpm: null }, { bpm: null }), null);
});

test("Labels: a half shift is half a beat and does not show up as a clock error", () => {
  const clock = runningClock();
  const estimate = { time: 10.02, period: 0.5 };
  assert.equal(clockError(estimate, clock), 0.02);
  const before = countState(clock, 10);
  clock.shiftHalf();
  assert.equal(correctionDelta("halfShift", before, countState(clock, 10)).deltaBeats, 0.5);
  assert.equal(clockError(estimate, clock), 0.02);
});

// --- Page text (same checks as test/ui.html, without a browser) ---
// --- 화면 문구(브라우저 없이 test/ui.html과 같은 검사) ---

test("i18n: every message exists in both languages and matches usage", async () => {
  const keys = new Set([...Object.keys(ko), ...Object.keys(en)]);
  for (const k of keys) {
    assert.ok(k in ko && k in en, `missing translation: ${k}`);
    assert.equal(typeof ko[k], typeof en[k], `argument mismatch: ${k}`);
    const text = typeof en[k] === "function" ? en[k]({ unit: "phrase", name: "B", n: 2, seconds: 1, version: APP_VERSION }) : en[k];
    assert.equal(/[가-힣]/.test(String(text)), false, `Korean text in English message ${k}: ${text}`);
  }
  assert.equal(en["cue.left"]({ n: 1 }), "1 bar left");
  assert.equal(en["cue.left"]({ n: 2 }), "2 bars left");
  assert.equal(en["settings.telemetryCount"]({ n: 1 }), "1 event stored");
  assert.equal(en["settings.telemetryCount"]({ n: 3 }), "3 events stored");
  assert.equal(en["settings.version"]({ version: APP_VERSION }), `Version ${APP_VERSION}`);
  assert.equal(ko["settings.version"]({ version: APP_VERSION }), `버전 ${APP_VERSION}`);

  const page = await readFile(join(here, "../index.html"), "utf8");
  const script = await readFile(join(here, "../src/ui/main.js"), "utf8");
  const used = [
    ...[...page.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]),
    ...[...page.matchAll(/data-i18n-label="([^"]+)"/g)].map((m) => m[1]),
    ...[...script.matchAll(/"((?:status|hint|count|bar|map|cue|action|form|adjust|lock|settings|level|error|warn|value|mode)\.[\w.]+)"/g)].map((m) => m[1]),
    ...[...script.matchAll(/setStat\("(\w+)"/g)].map((m) => `stat.${m[1]}`),
    ...["auto", "phrase8", "aaba", "blues12", "phrase4", "phrase12", "phrase16", "none"].map((key) => `form.${key}`),
    ...["loading", "ready", "requesting", "detecting", "check", "counting", "silent", "error", "unsupported"].map((s) => `status.${s}`),
  ];
  const missing = used.filter((k) => !keys.has(k));
  assert.deepEqual(missing, [], "every message the page uses must exist");
});

test("Settings markup: the dialog has the opt-in toggle, download and clear controls", async () => {
  const page = await readFile(join(here, "../index.html"), "utf8");
  assert.match(page, /<input id="telemetryEnabled" type="checkbox">/);
  assert.match(page, /id="telemetryDownload"/);
  assert.match(page, /id="telemetryClear"/);
  // The toggle is not checked in the markup: off by default before any script runs.
  // 마크업에 체크 표시가 없다: 스크립트가 돌기 전 기본은 꺼짐.
  assert.equal(/id="telemetryEnabled"[^>]*checked/.test(page), false);
  // The version line sits at the bottom of the Settings dialog, after the tuning log section.
  // 버전 줄은 설정 다이얼로그 맨 아래, 조정 기록 영역 뒤에 둔다.
  assert.ok(page.indexOf('id="appVersion"') > page.indexOf('id="telemetryClear"'));
});

test("Version: package.json version matches APP_VERSION and uses 000.MMM.PPP", async () => {
  const pkg = JSON.parse(await readFile(join(here, "../package.json"), "utf8"));
  assert.match(pkg.version, /^\d{3}\.\d{3}\.\d{3}$/);
  assert.equal(pkg.version, APP_VERSION, "package.json and src/version.js must agree");
});

test("Tap compensation finds the intended beat across tempos and output delays", () => {
  for (const bpm of [110, 140, 180]) {
    const clock = startedClock();
    clock.period = 60 / bpm;
    for (const intended of [4, 17]) {
      for (const reactionMs of [150, 250, 350]) {
        for (const jitterMs of [-40, 0, 40]) {
          for (const [outputMs, offsetMs] of [[0, SPEAKER_OFFSET_MS], [300, BLUETOOTH_OFFSET_MS]]) {
            const tapTime = clock.timeOf(intended) + (reactionMs + jitterMs + outputMs) / 1000;
            const result = compensateTap(clock, tapTime, offsetMs);
            assert.equal(result.beatIndex, intended, `${bpm} BPM, ${reactionMs} ms, ${jitterMs} ms, ${outputMs} ms`);
            const index = clock.countAt(tapTime).index;
            assert.equal(clock.anchorBeat(result.beatIndex), true);
            assert.equal(clock.countAt(tapTime).index, index);
            assert.ok(clock.countAt(tapTime).bar >= 0);
          }
        }
      }
    }
  }
});

test("At 180 BPM a late raw tap misses the intended first beat", () => {
  const clock = startedClock();
  clock.period = 60 / 180;
  const intended = 4;
  const tapTime = clock.timeOf(intended) + 0.350;
  assert.equal(Math.round(clock.indexAt(tapTime)), intended + 1);
  assert.equal(compensateTap(clock, tapTime).beatIndex, intended);
});

test("Tap compensation clamps offsets, requires a running clock and cannot anchor in the future", () => {
  const clock = startedClock();
  clock.period = 60 / 110;
  const tapTime = clock.timeOf(4) - 0.01;
  assert.equal(compensateTap(clock, tapTime).beatIndex, 3);
  assert.equal(compensateTap(clock, tapTime, -5).latencyOffsetMs, 0);
  assert.equal(compensateTap(clock, tapTime, 900).latencyOffsetMs, 700);
  assert.equal(compensateTap(clock, tapTime, NaN).latencyOffsetMs, SPEAKER_OFFSET_MS);
  assert.equal(compensateTap(clock, NaN), null);
  clock.reset();
  assert.equal(compensateTap(clock, tapTime), null);
});

test("Whole- and half-beat adjustments move the anchor in either direction and preserve the form", () => {
  const clock = startedClock();
  clock.anchorBeat(4);
  const start = clock.timeOf(clock.barStart);
  for (const [change, offset] of [
    [() => clock.shiftAnchorHalf(-1), -0.5],
    [() => clock.shiftAnchorHalf(-1), -1],
    [() => clock.shiftBeat(1), 0],
    [() => clock.shiftAnchorHalf(1), 0.5],
    [() => clock.shiftAnchorHalf(1), 1],
    [() => clock.shiftBeat(-1), 0],
  ]) {
    change();
    assert.equal(clock.timeOf(clock.barStart), start + clock.period * offset);
    assert.equal(clock.formSet, true);
  }
});

test("Undo restores beat, form, tempo and half-beat state within the same run", () => {
  const clock = startedClock();
  clock.anchorBeat(3);
  clock.shiftAnchorHalf(1);
  const before = clock.snapshot();
  clock.anchorBeat(8, false);
  clock.scaleTempo(2, 18);
  clock.shiftAnchorHalf(-1);
  assert.equal(clock.restore(before), true);
  assert.deepEqual(clock.snapshot(), before);
  clock.reset();
  assert.equal(clock.restore(before), false);
});

test("Duplicate taps are suppressed for 120 ms", () => {
  assert.equal(isDuplicateTap(1000, -Infinity), false);
  assert.equal(isDuplicateTap(1119, 1000), true);
  assert.equal(isDuplicateTap(1120, 1000), false);
});

const featureBar = (index, length) => ({
  index,
  chroma: Array.from({ length: 12 }, (_, note) => Number(note === index % length)),
  energy: [0.5, 0.3, 0.2],
  accent: index % length === 0 ? 0.9 : 0.2,
});

test("Phrase finder waits for repeat evidence and proposes 8 or 12 bars at an even bar boundary", () => {
  for (const length of [8, 12]) {
    const estimator = new PhraseEstimator();
    for (let index = 0; index < 16; index++) {
      assert.notEqual(estimator.add(featureBar(index, length)).status, "proposal");
    }
    const proposal = estimator.add(featureBar(16, length));
    assert.equal(proposal.status, "proposal");
    assert.equal(proposal.phraseBars, length);
    assert.equal(proposal.atBar, 17);
    assert.equal(proposal.boundary, Math.floor(17 / length) * length);
    assert.ok(proposal.confidence >= 0.65);
  }
});

test("Ambiguous repeats stay weak and a manual correction suppresses 32 complete bars", () => {
  const estimator = new PhraseEstimator();
  for (let index = 0; index < 24; index++) {
    const result = estimator.add(featureBar(index, 4));
    assert.notEqual(result.status, "proposal");
    if (index >= 15) assert.equal(result.status, "weak");
  }
  estimator.manualCorrection();
  for (let index = 0; index < 32; index++) {
    assert.equal(estimator.add(featureBar(index, 8)).status, "manual");
  }
  assert.equal(estimator.add(featureBar(32, 8)).status, "collecting");
  assert.equal(estimator.add(featureBar(33, 8)).status, "proposal");
  assert.equal(estimator.add(featureBar(36, 8)).status, "collecting");
});

test("A confidence dip keeps the history but cannot publish a candidate", () => {
  const estimator = new PhraseEstimator();
  for (let index = 0; index < 16; index++) estimator.add(featureBar(index, 8));
  assert.equal(estimator.add(featureBar(16, 8), false).status, "weak");
  assert.equal(estimator.add(featureBar(17, 8), true).status, "proposal");
});

async function syntheticFormProposals(options, bars, mode = "studio") {
  const bytes = await readFile(join(here, "../model/mel_filterbank.bin"));
  const melBank = new MelBank(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4));
  const bpm = 160;
  const period = 60 / bpm;
  const lead = 0.6;
  const { samples } = synthSwing({ bpm, seconds: lead + period * 4 * bars, lead, ...options });
  const spectrum = new RollingSpectrogram(melBank, FPS * 2);
  spectrum.capturePitch = true;
  const frames = new FormFrameFeatures(melBank);
  const collector = new FormBarFeatures();
  const estimator = new PhraseEstimator({ mode });
  const proposals = [];
  for (let i = 0; i < samples.length; i += HOP * 10) {
    spectrum.push(samples.subarray(i, i + HOP * 10));
    const latest = frames.read(spectrum.frames);
    for (const bar of collector.push(latest, lead, period)) {
      const result = estimator.add(bar);
      if (result.status === "proposal") proposals.push(result);
    }
  }
  return proposals;
}

test("Mel features produce repeat candidates for synthetic 8- and 12-bar swing", async () => {
  for (const length of [8, 12]) {
    const proposals = await syntheticFormProposals({ phraseBars: length }, 37);
    assert.ok(proposals.some(result => result.phraseBars === length), `${length} bars`);
    assert.ok(proposals.every(result => !(result.boundary % 2) && result.boundary <= result.atBar));
    assert.equal(proposals.at(-1).phraseBars, length);
    const matches = proposals.filter(result => result.phraseBars === length && result.boundary % length === 0);
    assert.ok(matches.length / proposals.length >= 0.8, `${length}-bar fixture boundary matches`);
  }
});

function songBars(roots, count, start = 0, estimator = new PhraseEstimator()) {
  return Array.from({ length: count }, (_, index) => {
    const bar = featureBar(index + start, roots.length);
    bar.chroma = Array.from({ length: 12 }, (_, note) => Number(note === roots[index % roots.length]));
    return estimator.add(bar);
  });
}

test("AABA classifies each section without assuming the chorus starts on bar zero", () => {
  const a = [0, 2, 4, 7, 5, 2, 7, 0];
  const b = [1, 1, 8, 8, 6, 6, 11, 11];
  const proposals = songBars([...a, ...a, ...b, ...a], 72, 3).filter(x => x.pattern === "aaba");
  assert.deepEqual(new Set(proposals.map(x => x.section)), new Set(["A1", "A2", "B", "A3"]));
  assert.ok(proposals.every(x => x.boundary % 32 === 3));
  assert.ok(proposals.some(x => x.section === "B" && x.atBar === 51));
  assert.ok(songBars([...a, ...a, ...b, ...b], 72).every(x => x.pattern !== "aaba"));
});

test("Blues requires more than a 12-bar loop and reports all three four-bar groups", () => {
  const blues = [0, 0, 0, 0, 5, 5, 0, 0, 7, 5, 0, 7].map(note => (note + 9) % 12);
  const proposals = songBars(blues, 48, 2).filter(x => x.pattern === "blues12");
  assert.deepEqual(new Set(proposals.map(x => x.section)), new Set([1, 2, 3]));
  assert.ok(proposals.every(x => x.boundary % 12 === 2));
  assert.ok(songBars([...Array(12).keys()], 48).every(x => x.pattern !== "blues12"));
  const estimator = new PhraseEstimator();
  estimator.manualCorrection();
  assert.ok(songBars(blues, 32, 0, estimator).every(x => x.status === "manual"));
});

test("Learns ABAC and ABC without a preset and waits through two cycles", () => {
  const a = Array(8).fill(0), b = Array(8).fill(5), c = Array(8).fill(9);
  for (const [roots, expected] of [[[...a, ...b, ...a, ...c], "ABAC"], [[...a, ...b, ...c], "ABC"]]) {
    const results = songBars(roots, 3 * roots.length);
    assert.ok(results.slice(0, 2 * roots.length).every(result => result.pattern !== "learned"));
    const proposals = results.filter(result => result.pattern === "learned");
    assert.ok(proposals.length > 1, expected);
    for (const result of proposals) {
      assert.equal(result.form.sections.map(section => section.name).join(""), expected);
      assert.ok(result.form.sections.every(section => section.bars === 8));
      assert.equal(result.section, locate(result.form, result.atBar - result.boundary).name);
    }
  }
});

test("Learns clearly repeated sections with different lengths and ignores short loops", () => {
  const roots = [...Array(8).fill(0), ...Array(4).fill(5), ...Array(8).fill(0), ...Array(12).fill(9)];
  const proposal = songBars(roots, 70).find(result => result.pattern === "learned");
  assert.deepEqual(proposal?.form.sections, [
    { name: "A", bars: 8 }, { name: "B", bars: 4 }, { name: "A", bars: 8 }, { name: "C", bars: 12 },
  ]);
  assert.ok(songBars([0, 5, 0, 7], 100).every(result => result.pattern !== "learned"));
});

test("Dance beats continue from 1 through 8 across two bars and wrap with the next pair", () => {
  assert.deepEqual([0, 1, 2].flatMap(bar => [1, 2, 3, 4].map(beat => danceCount({ bar, beat }))),
    [1, 2, 3, 4, 5, 6, 7, 8, 1, 2, 3, 4]);
  assert.equal(danceCount({ bar: -1, beat: 4 }), 8);
});

test("Song form starts on automatic detection and keeps a valid manual choice", async () => {
  assert.equal(AUTO_FORM, "auto");
  assert.equal(DEFAULT_FORM_CHOICE, "auto");
  // A fresh visit (empty menu) or an unknown value lands on automatic detection.
  // 처음 연 화면(빈 메뉴)이나 알 수 없는 값은 자동 감지로 간다.
  assert.equal(pickFormChoice(undefined), "auto");
  assert.equal(pickFormChoice(""), "auto");
  assert.equal(pickFormChoice(null), "auto");
  assert.equal(pickFormChoice("bogus"), "auto");
  assert.equal(pickFormChoice("learned"), "auto");
  // Explicit choices, including the old 8-bar phrase, stay as chosen.
  // 직접 고른 값은 기존 8마디 프레이즈까지 그대로 유지한다.
  assert.equal(pickFormChoice("auto"), "auto");
  assert.ok(Object.keys(FORMS).every((key) => pickFormChoice(key) === key));
  assert.equal(pickFormChoice("learned", { learned: true }), "learned");
  assert.equal(pickFormChoice("learned", { learned: false }), "auto");
  // The page must not preselect 8-bar phrase any more, and must keep the menu value on a language change.
  // 화면이 더 이상 8마디 프레이즈를 미리 고르지 않고, 언어를 바꿔도 메뉴 값을 유지하는지 본다.
  const script = await readFile(join(here, "../src/ui/main.js"), "utf8");
  assert.equal(/\|\|\s*"phrase8"/.test(script), false, "no hard-coded phrase8 default");
  assert.match(script, /pickFormChoice\(\$\("form"\)\.value/);
  assert.match(script, /\$\("form"\)\.value = pickFormChoice\(selected/);
});

test("Synthetic audio produces AABA bridge and blues turnaround candidates", async () => {
  const aaba = (await syntheticFormProposals({ songForm: "aaba" }, 68)).filter(x => x.pattern === "aaba");
  assert.ok(aaba.some(x => x.section === "B"), "AABA bridge");
  assert.ok(aaba.filter(x => x.boundary % 32 === 0).length / aaba.length >= 0.75, "AABA phase");
  const blues = (await syntheticFormProposals({ songForm: "blues12" }, 48)).filter(x => x.pattern === "blues12");
  assert.ok(blues.some(x => x.section === 3), "blues turnaround");
  assert.ok(blues.filter(x => x.boundary % 12 === 0).length / blues.length >= 0.75, "blues phase");
});

// --- Auto find progress and studio/live mode ---
// --- 자동 찾기 진행률과 음원/라이브 모드 ---

const nearChroma = (note, main = 0.7, spread = 0.505) => Array.from({ length: 12 }, (_, n) =>
  n === note ? main : n === (note + 3) % 12 || n === (note + 6) % 12 ? spread : 0);
const noteBar = (index, note, accentEvery = 8) => ({
  index,
  chroma: Array.from({ length: 12 }, (_, n) => Number(n === note)),
  energy: [0.5, 0.3, 0.2],
  accent: index % accentEvery === 0 ? 0.9 : 0.2,
});
const nearRoots = [0, 2, 4, 7, 5, 2, 7, 0];
// Every second 8-bar cycle is a softened repeat: the chroma cosine against the exact cycle is 0.70.
// 두 번째 8마디 주기를 부드럽게 바꿔 정확한 주기와의 크로마 코사인이 0.70이 되게 한다.
const nearRepeatBars = (count) => Array.from({ length: count }, (_, index) => {
  const note = nearRoots[index % 8];
  const bar = noteBar(index, note);
  return Math.floor(index / 8) % 2 === 0 ? bar : { ...bar, chroma: nearChroma(note) };
});

const nearAabaChroma = (note) => Array.from({ length: 12 }, (_, n) =>
  n === note ? 0.76 : n === (note + 4) % 12 || n === (note + 7) % 12 ? 0.46 : 0);
const nearAabaRoots = { a: [0, 2, 4, 7, 5, 2, 7, 0], b: [1, 1, 8, 8, 6, 6, 11, 11] };
// A1 is exact and A2, B, A3 are softened: every A-pair is below the studio 0.80 gate and above the live 0.72 gate.
// A1은 정확하고 A2·B·A3은 부드럽게 바꿔 A끼리 유사도가 음원 문턱 0.80 아래, 라이브 문턱 0.72 위에 있게 한다.
function nearAabaBars(count) {
  const bars = [];
  let index = 0;
  for (let cycle = 0; bars.length < count; cycle++) {
    for (const [block, roots] of [["a1", nearAabaRoots.a], ["a2", nearAabaRoots.a], ["b", nearAabaRoots.b], ["a3", nearAabaRoots.a]]) {
      for (const root of roots) {
        if (bars.length >= count) break;
        const note = block === "b" ? (root + 5) % 12 : root;
        const bar = noteBar(index++, note, 32);
        bars.push(block === "a1" ? bar : { ...bar, chroma: nearAabaChroma(note) });
      }
    }
  }
  return bars;
}

test("Auto find reports collected bars, the next target and manual hold remaining", () => {
  const estimator = new PhraseEstimator();
  assert.equal(estimator.mode, "studio", "studio is the default mode");
  const first = estimator.add(featureBar(0, 8));
  assert.equal(first.status, "collecting");
  assert.equal(first.barsCollected, 1);
  assert.equal(first.targetBars, 16);
  assert.equal(first.holdRemaining, 0);
  let result;
  for (let index = 1; index < 16; index++) result = estimator.add(featureBar(index, 8));
  assert.equal(result.barsCollected, 16);
  assert.equal(result.targetBars, 32);
  const proposal = estimator.add(featureBar(16, 8));
  assert.equal(proposal.status, "proposal");
  assert.equal(proposal.barsCollected, 17);
  assert.equal(proposal.targetBars, 32);
  assert.equal(proposal.holdRemaining, 0);
  for (let index = 17; index < 110; index++) result = estimator.add(featureBar(index, 8));
  assert.equal(result.barsCollected, 97, "the bar history covers two 48-bar cycles and their boundary");
  estimator.manualCorrection();
  const snapshot = estimator.snapshot();
  assert.deepEqual([snapshot.status, snapshot.holdRemaining, snapshot.barsCollected], ["manual", 32, 0]);
  for (let index = 0; index < 32; index++) {
    result = estimator.add(featureBar(index, 8));
    assert.equal(result.status, "manual");
    assert.equal(result.holdRemaining, 31 - index);
  }
  assert.equal(estimator.add(featureBar(32, 8)).status, "collecting");
});

test("Studio keeps the original weights while live raises harmony and relaxes the repeat gate", () => {
  assert.equal(PROFILES.studio.harmony, 0.85);
  assert.equal(PROFILES.studio.energy, 0.15);
  assert.equal(PROFILES.live.harmony, 0.95);
  assert.equal(PROFILES.live.energy, 0.05);
  assert.ok(PROFILES.live.repeat.minScore < PROFILES.studio.repeat.minScore);
  assert.ok(PROFILES.live.aaba.minSame < PROFILES.studio.aaba.minSame);
  assert.ok(PROFILES.live.blues.home < PROFILES.studio.blues.home);
  // Same harmony, different timbre: live cares less about the energy difference.
  // 화성은 같고 음색만 다를 때: 라이브가 에너지 차이의 영향을 덜 받는다.
  const same = { chroma: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], energy: [1, 0, 0] };
  const timbreShift = { chroma: same.chroma, energy: [0, 0, 1] };
  assert.ok(barSimilarity(same, timbreShift, "live") > barSimilarity(same, timbreShift, "studio"));
  // Different harmony, same timbre: the harmonic share decides more in live.
  // 화성만 다르고 음색은 같을 때: 라이브에서 화성 비중이 더 크게 작용한다.
  const otherHarmony = { chroma: [0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], energy: same.energy };
  assert.ok(barSimilarity(same, otherHarmony, "studio") > barSimilarity(same, otherHarmony, "live"));
  // The same softened 8-bar repeat scores 0.745 in studio (below 0.75) and 0.715 in live (above 0.68).
  // 같은 부드러운 8마디 반복의 점수는 음원 0.745(문턱 0.75 미달), 라이브 0.715(문턱 0.68 통과)이다.
  const bars = nearRepeatBars(36);
  const studio = new PhraseEstimator({ mode: "studio" });
  const live = new PhraseEstimator({ mode: "live" });
  let studioResult;
  let liveProposal;
  for (const bar of bars) {
    studioResult = studio.add(bar);
    const result = live.add(bar);
    if (!liveProposal && result.status === "proposal") liveProposal = result;
  }
  assert.equal(studioResult.status, "weak");
  assert.equal(liveProposal?.phraseBars, 8);
  assert.ok(liveProposal.confidence >= PROFILES.live.repeat.minConfidence);
});

test("Live relaxes the AABA gate while studio keeps the original one", () => {
  const bars = nearAabaBars(40);
  const run = (mode) => {
    const estimator = new PhraseEstimator({ mode });
    return bars.map((bar) => estimator.add(bar));
  };
  assert.equal(run("studio").some((r) => r.pattern === "aaba"), false);
  assert.ok(run("live").some((r) => r.pattern === "aaba"));
});

test("After 32 bars a below-threshold candidate appears only as an unconfirmed hint", () => {
  const estimator = new PhraseEstimator({ mode: "studio" });
  let result;
  for (const bar of nearRepeatBars(36)) result = estimator.add(bar);
  assert.equal(result.status, "weak");
  assert.deepEqual(result.bestHint, { kind: "phrase", phraseBars: 8, bars: 8, score: result.bestHint.score });
  assert.ok(result.bestHint.score >= 0.5 && result.bestHint.score < 1, `score ${result.bestHint.score}`);
  const aaba = new PhraseEstimator({ mode: "studio" });
  let aabaResult;
  for (const bar of nearAabaBars(40)) aabaResult = aaba.add(bar);
  assert.equal(aabaResult.status, "weak");
  assert.equal(aabaResult.bestHint?.kind, "song");
  assert.equal(aabaResult.bestHint?.pattern, "aaba");
  const early = new PhraseEstimator();
  let earlyResult;
  for (const bar of nearRepeatBars(24)) earlyResult = early.add(bar);
  assert.equal(earlyResult.status, "weak");
  assert.equal(earlyResult.bestHint, undefined, "no hint before one full chorus");
});

test("Live holds the last stable suggestion through a downbeat dip while studio reports weak", () => {
  const studio = new PhraseEstimator({ mode: "studio" });
  for (let index = 0; index < 17; index++) studio.add(featureBar(index, 8));
  assert.equal(studio.add(featureBar(17, 8), false).status, "weak");

  const live = new PhraseEstimator({ mode: "live" });
  let proposal;
  for (let index = 0; index < 17; index++) proposal = live.add(featureBar(index, 8));
  assert.equal(proposal.status, "proposal");
  for (let index = 17; index < 17 + PROFILES.live.stableBars; index++) {
    const held = live.add(featureBar(index, 8), false);
    assert.equal(held.status, "proposal");
    assert.equal(held.held, true);
    assert.equal(held.phraseBars, 8);
    assert.equal(held.atBar, proposal.atBar);
  }
  const expired = live.add(featureBar(17 + PROFILES.live.stableBars, 8), false);
  assert.equal(expired.status, "weak");
  assert.notEqual(expired.held, true);
});

test("Live keeps the held suggestion across a grid reset and studio clears it", () => {
  for (const mode of ["studio", "live"]) {
    const estimator = new PhraseEstimator({ mode });
    for (let index = 0; index < 17; index++) estimator.add(featureBar(index, 8));
    estimator.softReset(0);
    const snapshot = estimator.snapshot();
    if (mode === "live") {
      assert.equal(snapshot.status, "proposal");
      assert.equal(snapshot.held, true);
      assert.equal(snapshot.barsCollected, 0);
      const next = estimator.add(featureBar(17, 8));
      assert.equal(next.status, "proposal");
      assert.equal(next.held, true);
    } else {
      assert.equal(snapshot.status, "collecting");
      assert.notEqual(snapshot.held, true);
    }
  }
});

test("Manual correction holds 32 bars in studio and 16 in live", () => {
  for (const [mode, hold] of [["studio", 32], ["live", 16]]) {
    const estimator = new PhraseEstimator({ mode });
    estimator.manualCorrection();
    assert.deepEqual([estimator.snapshot().status, estimator.snapshot().holdRemaining], ["manual", hold]);
    for (let index = 0; index < hold; index++) {
      const result = estimator.add(featureBar(index, 8));
      assert.equal(result.status, "manual");
      assert.equal(result.holdRemaining, hold - 1 - index);
    }
    const after = estimator.add(featureBar(hold, 8));
    assert.notEqual(after.status, "manual");
    assert.equal(after.holdRemaining, 0);
  }
});

test("Listen mode defaults to studio, accepts live and survives blocked storage", () => {
  assert.deepEqual(LISTEN_MODES, ["studio", "live"]);
  assert.equal(pickListenMode(null), "studio");
  assert.equal(pickListenMode("unknown"), "studio");
  assert.equal(pickListenMode("live"), "live");
  const storage = fakeStorage();
  assert.equal(readListenMode(storage), "studio");
  saveListenMode("live", storage);
  assert.equal(storage.getItem(LISTEN_MODE_KEY), "live");
  assert.equal(readListenMode(storage), "live");
  saveListenMode("bogus", storage);
  assert.equal(readListenMode(storage), "studio");
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(readListenMode(blocked), "studio");
  assert.doesNotThrow(() => saveListenMode("live", blocked));
});

test("BC-03: automatic form switch defaults on, can be turned off, and the settings explain it", async () => {
  assert.equal(AUTO_SWITCH_KEY, "barcount.autoSwitch");
  assert.equal(DEFAULT_AUTO_SWITCH, true);
  assert.equal(pickAutoSwitch(null), true);
  assert.equal(pickAutoSwitch("on"), true);
  assert.equal(pickAutoSwitch("off"), false);
  assert.equal(pickAutoSwitch("false"), false);
  assert.equal(pickAutoSwitch("unknown"), true);
  const storage = fakeStorage();
  assert.equal(readAutoSwitch(storage), true);
  saveAutoSwitch(false, storage);
  assert.equal(storage.getItem(AUTO_SWITCH_KEY), "off");
  assert.equal(readAutoSwitch(storage), false);
  saveAutoSwitch(true, storage);
  assert.equal(storage.getItem(AUTO_SWITCH_KEY), "on");
  assert.equal(readAutoSwitch(storage), true);
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.equal(readAutoSwitch(blocked), true);
  assert.doesNotThrow(() => saveAutoSwitch(false, blocked));

  const page = await readFile(join(here, "../index.html"), "utf8");
  assert.match(page, /<input id="autoSwitchEnabled" type="checkbox" checked>/);
  assert.match(page, /data-i18n="settings\.autoSwitchNote"/);
  assert.match(page, /<button id="formAccept" type="button" hidden>/);
  assert.equal(ko["form.auto"], "자동 찾기 · 자동 적용");
  assert.equal(ko["form.autoManual"], "자동 찾기 · 수동 수락");
  assert.equal(en["form.auto"], "Auto find · auto-apply");
  assert.equal(en["form.autoManual"], "Auto find · manual accept");
  assert.equal(ko["form.searchAccept"]({ bars: 8 }), "8마디 사용");
  assert.equal(en["form.searchAccept"]({ bars: 8 }), "Use 8-bar phrase");
  assert.equal(ko["form.searchUseSong"]({ name: "32마디 AABA" }), "32마디 AABA 사용");
  assert.equal(en["form.searchUseSong"]({ name: "32-bar AABA" }), "Use 32-bar AABA");
  assert.match(ko["form.searchProposalManual"]({ bars: 8, strong: true, current: "8마디 프레이즈" }), /수락하면 적용/);
  assert.match(en["form.searchProposalManual"]({ bars: 8, strong: false, current: "8-bar phrase" }), /accept to apply/);
  assert.match(ko["form.searchSongProposalManual"]({ name: "32마디 AABA", section: "B", current: "8마디 프레이즈" }), /수락하면 적용/);
  assert.match(en["form.searchSongProposalManual"]({ name: "32-bar AABA", section: "B", current: "8-bar phrase" }), /accept to apply/);
  // The settings notice says the threshold, the manual accept mode and manual recovery.
  assert.match(ko["settings.autoSwitchNote"], /0\.80/);
  assert.match(ko["settings.autoSwitchNote"], /수락 버튼/);
  assert.match(ko["settings.autoSwitchNote"], /복구·고정/);
  assert.match(en["settings.autoSwitchNote"], /0\.80/);
  assert.match(en["settings.autoSwitchNote"], /accept button/);
  assert.match(en["settings.autoSwitchNote"], /restores and fixes/);

  // Toggle gate: 0.80 at a boundary applies with the switch on; 0.799 or the switch off does not.
  const candidate = { status: "proposal", held: false, pattern: "aaba", section: "A1", atBar: 32, boundary: 32, confidence: 0.8 };
  assert.equal(shouldAutoApply(candidate), true);
  assert.equal(shouldAutoApply(candidate, { autoSwitch: true }), true);
  assert.equal(shouldAutoApply({ ...candidate, confidence: 0.799 }, { autoSwitch: true }), false);
  assert.equal(shouldAutoApply({ ...candidate, confidence: 0.95 }, { autoSwitch: false }), false);
  assert.equal(shouldAutoApply({ ...candidate, confidence: 0.95, sectionBoundary: { confirmed: true } }, { autoSwitch: false }), false);
});

test("i18n: auto find progress, hint and mode messages exist in both languages", async () => {
  for (const key of ["mode.label", "mode.studio", "mode.live", "form.searchIdle", "form.searchCollecting",
    "form.searchChecking", "form.searchWeak", "form.searchWeakHint", "form.searchManual",
    "form.searchProposal", "form.searchProposalHeld", "form.searchSongProposal", "form.searchSongHeld",
    "form.searchHintAaba", "form.searchHintBlues", "form.searchHintBars", "form.searchBlues"]) {
    assert.ok(key in ko && key in en, `missing translation: ${key}`);
  }
  assert.equal(ko["form.searchCollecting"]({ collected: 18, target: 32, current: "8마디 프레이즈" }), "자동 분석 중 (18/32마디) · 현재 8마디 프레이즈");
  assert.equal(en["form.searchCollecting"]({ collected: 18, target: 32, current: "8-bar phrase" }), "Auto analysis (18/32 bars) · Current: 8-bar phrase");
  assert.equal(ko["form.searchManual"]({ remaining: 20, current: "8마디 프레이즈" }), "수동 보정 후 대기 (20마디 남음) · 현재 8마디 프레이즈");
  assert.equal(ko["form.searchWeak"]({ collected: 24, current: "8마디 프레이즈" }), "신호가 약해 유지 중 (24마디) · 현재 8마디 프레이즈");
  assert.equal(ko["form.searchWeakHint"]({ hint: "AABA 0.52", current: "8마디 프레이즈" }), "신호가 약해 유지 중 · 후보 미확정, 가장 근접: AABA 0.52 · 현재 8마디 프레이즈");
  assert.match(en["form.searchWeakHint"]({ hint: "AABA 0.52", current: "8-bar phrase" }), /candidate unconfirmed/);
  assert.equal(en["form.searchManual"]({ remaining: 1, current: "8-bar phrase" }), "Waiting after manual correction (1 bar left) · Current: 8-bar phrase");
  assert.equal(ko["form.searchHintBars"]({ bars: 8 }), "8마디");
  assert.equal(en["form.searchHintBars"]({ bars: 8 }), "8-bar");
  assert.equal(ko["mode.studio"], "음원 (기본)");
  assert.equal(ko["mode.live"], "라이브 / 변주");
  assert.equal(en["mode.studio"], "Studio (default)");
  assert.equal(en["mode.live"], "Live / variations");
  const page = await readFile(join(here, "../index.html"), "utf8");
  assert.match(page, /<select id="listenMode"[^>]*data-i18n-label="mode.label"/);
});

test("Live mode finds synthetic 8-bar and AABA candidates too", async () => {
  const eight = await syntheticFormProposals({ phraseBars: 8, room: true }, 37, "live");
  assert.ok(eight.some((result) => result.phraseBars === 8));
  const aaba = (await syntheticFormProposals({ songForm: "aaba", room: true }, 68, "live"))
    .filter((result) => result.pattern === "aaba");
  assert.ok(aaba.some((result) => result.section === "B"), "AABA bridge");
});

test("Live mode does not turn noise into proposals", async () => {
  const bytes = await readFile(join(here, "../model/mel_filterbank.bin"));
  const melBank = new MelBank(new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4));
  const period = 60 / 160;
  const lead = 0.6;
  for (const seed of [1, 2]) {
    const length = Math.floor((lead + period * 4 * 40) * SAMPLE_RATE);
    const samples = new Float32Array(length);
    let state = seed;
    const rand = () => (state = (state * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < length; i++) samples[i] = (rand() * 2 - 1) * 0.12;
    const spectrum = new RollingSpectrogram(melBank, FPS * 2);
    spectrum.capturePitch = true;
    const frames = new FormFrameFeatures(melBank);
    const collector = new FormBarFeatures();
    const estimator = new PhraseEstimator({ mode: "live" });
    let bars = 0;
    for (let i = 0; i < samples.length; i += HOP * 10) {
      spectrum.push(samples.subarray(i, i + HOP * 10));
      for (const bar of collector.push(frames.read(spectrum.frames), lead, period)) {
        bars++;
        const result = estimator.add(bar);
        assert.notEqual(result.status, "proposal", `noise seed ${seed} bar ${bars} must not propose`);
        assert.equal(result.bestHint, undefined, `noise seed ${seed} bar ${bars} must not hint`);
      }
    }
    assert.ok(bars >= 36, `expected 36+ noise bars, got ${bars}`);
  }
});

// --- Runner ---
// --- 실행기 ---

let failed = 0;
for (const { name, fn } of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}`);
    console.log(`     ${error?.message ?? error}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
if (failed) process.exitCode = 1;
