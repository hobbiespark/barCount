import { BeatClock } from "../engine/clock.js";
import { AUTO_FORM, danceCount, FORMS, locate, pickFormChoice } from "../engine/form.js";
import { FormBarFeatures } from "../engine/form-features.js";
import { PhraseEstimator } from "../engine/form-estimator.js";
import { shouldAutoApply } from "../engine/boundary.js";
import { readAutoSwitch, saveAutoSwitch } from "../engine/auto-switch.js";
import { LISTEN_MODES, pickListenMode, readListenMode, saveListenMode } from "../engine/listen-mode.js";
import { BLUETOOTH_OFFSET_MS, compensateTap, isDuplicateTap, SPEAKER_OFFSET_MS, TAP_UNDO_MS } from "../engine/phase-compensator.js";
import { SAMPLE_RATE } from "../engine/spectrogram.js";
import { Microphone, listDevices, looksBluetooth, unsupportedReason } from "../io/microphone.js";
import { clockError, correctionDelta } from "../telemetry/labels.js";
import { TelemetryLog } from "../telemetry/logger.js";
import { APP_VERSION } from "../version.js";
import { LOCALES, LOCALE_NAMES, initLocale, setLocale, t, translatePage } from "./i18n/index.js";

const $ = (id) => document.getElementById(id);
const beatCells = [...$("beats").children];
const correctionButtons = ["one", "formStart", "swap", "openAdjust", "back", "forward", "backHalf", "forwardHalf", "slower", "faster", "auto"].map($);

const clock = new BeatClock();
// Off until the user turns it on in Settings. Nothing leaves the device.
// 설정에서 켜기 전까지는 꺼져 있다. 기기 밖으로 나가는 것은 없다.
const telemetry = new TelemetryLog();
let activeForm = "phrase8";
let form = FORMS[activeForm];
let learnedForm = null;
const phraseBars = new FormBarFeatures();
// Studio (recording) by default; live can be chosen in the auto find row and is saved on this device.
// 기본은 음원 모드. 라이브는 자동 찾기 줄에서 고르고 이 기기에 저장한다.
let listenMode = readListenMode();
// Automatic form switch at a boundary is allowed by default (BC-03 decision). Turning it off
// keeps proposals on screen and waits for the user's accept button.
// 경계에서의 자동 구조 전환은 기본 허용(BC-03 결정). 끄면 후보를 화면에 남기고 수락 버튼을 기다린다.
let autoSwitch = readAutoSwitch();
const phraseEstimator = new PhraseEstimator({ mode: listenMode });
let phraseGeneration = 0;
let phraseResult = { status: "collecting" };
let phraseGrid = null;
const microphone = new Microphone();
const worker = new Worker(new URL("../engine/worker.js", import.meta.url), { type: "module" });

// At most one inference summary per second keeps the 2,000-event ring useful for longer.
// 추론 요약은 1초에 최대 1건만 남겨 2,000건 링 버퍼를 더 오래 쓴다.
const INFERENCE_LOG_INTERVAL_MS = 1000;
let engineName = null;
let lastEstimate = null;
let lastModelMs = null;
let lastIntervalSeconds = null;
let lastInferenceLogAt = 0;

// What the page is doing when it is not listening: loading, ready, requesting, error or unsupported.
// 듣고 있지 않을 때 화면이 하는 일: loading, ready, requesting, error, unsupported
let mode = "loading";
let listening = false;
let modelReady = false;
let needsReset = false;
let silent = false;
let barIsClear = false;
let wakeLock = null;
let lastShown = null;
let notice = null;
let previousTapMs = -Infinity;
let tapUndo = null;
let tapUndoTimer = null;
const stats = new Map();
const modelTimes = [];

// --- State ---
// --- 상태 ---

function currentState() {
  if (!listening) return mode;
  if (clock.running) return barIsClear ? "counting" : "check";
  return silent ? "silent" : "detecting";
}

function setText(id, text) {
  if ($(id).textContent !== text) $(id).textContent = text;
}

// --- Opt-in tuning log ---
// --- 옵트인 조정 기록 ---

const round = (value, digits = 3) => (Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null);
const formKey = () => activeForm;
const autoFormSelected = () => $("form").value === AUTO_FORM;

/**
 * Current automatic estimate in flat derived numbers. Used as the "estimated" side of a correction label.
 * 보정 라벨의 "추정" 쪽에 쓰는 현재 자동 추정값. 평평한 파생 수치
 */
function snapshot() {
  const count = clock.countAt(microphone.time);
  return {
    bpm: clock.running ? round(clock.bpm, 1) : null,
    period: clock.running ? round(clock.period, 4) : null,
    beat: count ? count.beat : null,
    bar: count ? count.bar : null,
    barClarity: clock.running ? round(clock.barConfidence, 3) : null,
    formSet: clock.formSet,
    barLocked: clock.barLocked,
    tempoLocked: clock.tempoLocked,
    halfShift: clock.halfShift,
  };
}

/**
 * Logs the estimated value before a user correction and the corrected value after it, with their delta.
 * 사용자 보정 전의 추정값과 보정 뒤의 값, 그 차이를 기록한다.
 */
function recordCorrection(event, kind, before, extra = {}) {
  const after = snapshot();
  const delta = correctionDelta(kind, before, after);
  if (!delta) return;
  telemetry.record(event, {
    kind,
    form: formKey(),
    ...delta,
    confidence: lastEstimate ? round(lastEstimate.confidence, 3) : null,
    barClarity: after.barClarity,
    modelMs: lastModelMs == null ? null : Math.round(lastModelMs),
    intervalSeconds: lastIntervalSeconds,
    ...extra,
  });
}

/**
 * Logs one inference summary. Only derived numbers (tempo, confidence, timings, level summary); no audio.
 * 추론 요약 한 건. 파생 수치(템포, 신뢰도, 실행 시간, 음량 요약)만 담고 소리는 담지 않는다.
 */
function recordInference(data) {
  const est = data.estimate;
  let errorSec = null;
  let octaveRatio = null;
  if (clock.running) {
    octaveRatio = round(est.period / clock.period, 3);
    errorSec = clockError(est, clock);
  }
  telemetry.record("barcount.inference.summary", {
    bpm: clock.running ? round(clock.bpm, 1) : null,
    period: clock.running ? round(clock.period, 4) : null,
    confidence: round(est.confidence, 3),
    barClarity: clock.running ? round(clock.barConfidence, 3) : null,
    octaveRatio,
    rmsSummary: round(data.rms ?? 0, 4),
    silent: false,
    errorSec,
    modelMs: Math.round(data.modelMs),
    intervalSeconds: data.intervalSeconds,
    engine: engineName ?? "unknown",
    form: formKey(),
  });
}

/**
 * Logs the moment the music stops, once per silence instead of every silent poll.
 * 음악이 멈춘 순간을 조용한 동안 매번이 아니라 한 번만 기록한다.
 */
function recordSilence(data) {
  telemetry.record("barcount.inference.summary", {
    bpm: null,
    period: null,
    confidence: null,
    barClarity: null,
    octaveRatio: null,
    rmsSummary: round(data.rms ?? 0, 4),
    silent: true,
    errorSec: null,
    modelMs: 0,
    intervalSeconds: data.intervalSeconds,
    engine: engineName ?? "unknown",
    form: formKey(),
  });
}

/**
 * Passes the clock's start, jump, octave change and reset transitions to the tuning log.
 * 시계의 시작·점프·옥타브 변경·초기화 전환을 조정 기록으로 넘긴다.
 */
function drainClockEvents() {
  for (const { event, payload } of clock.drainEvents()) telemetry.record(event, { form: formKey(), ...payload });
}

function renderTelemetry() {
  $("telemetryEnabled").checked = telemetry.enabled;
  const n = telemetry.count;
  setText("telemetryStatus", t("settings.telemetryCount", { n }));
  $("telemetryDownload").disabled = n === 0;
  $("telemetryClear").disabled = n === 0;
}

function downloadTelemetry() {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "").replace("T", "-");
  const blob = new Blob([telemetry.toJSON()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `hobbiespark-telemetry-barcount-${stamp}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  telemetry.flush();
}

/**
 * @param {string|null} id Message to show, or null to hide it.
 *   보여 줄 문구. null이면 숨긴다
 */
function setNotice(id, args) {
  notice = id && { id, args };
  setText("notice", notice ? t(id, args) : "");
  $("notice").hidden = !notice;
  $("notice").classList.toggle("error", !!id?.startsWith("error."));
}

function renderState() {
  const running = listening && clock.running;
  // Use two thresholds so that the status does not flicker when the clarity hovers around one value.
  // 뚜렷함이 한 값 근처에서 오르내릴 때 상태가 깜빡이지 않도록 기준을 둘로 나눈다.
  barIsClear = running && clock.barConfidence > (barIsClear ? 0.25 : 0.4);

  const state = currentState();
  document.body.dataset.state = state;
  setText("status", t(`status.${state}`));
  setText("bpm", running ? String(Math.round(clock.bpm)) : "--");

  for (const button of correctionButtons) button.disabled = !running;
  $("fixes").hidden = !listening;
  $("formStart").hidden = !form.unit;
  $("fixes").classList.toggle("free", !form.unit);
  setText("formStart", form.unit ? t("action.formStart", { unit: form.unit }) : "");
  if (!running && $("adjust").open) $("adjust").close();
  const locks = [clock.barLocked && "lock.bar", clock.tempoLocked && "lock.tempo", clock.halfShift && "lock.half"].filter(Boolean);
  setText("lock", (locks.length ? locks : ["lock.none"]).map((id) => t(id)).join(", "));

  // A model that failed to load can only be retried by reloading the page.
  // 모델을 불러오지 못했으면 페이지를 다시 불러와야만 다시 시도할 수 있다.
  const mustReload = state === "error" && !modelReady;
  setText("toggle", t(listening ? "action.stop" : mustReload ? "action.reload" : "action.start"));
  $("toggle").classList.toggle("stop", listening);
  $("toggle").disabled = ["loading", "requesting", "unsupported"].includes(state);
  renderCount();
  renderPhraseSearch();
}

function hintLabel(hint) {
  const name = hint.kind === "song"
    ? t(hint.pattern === "aaba" ? "form.searchHintAaba" : "form.searchHintBlues")
    : t("form.searchHintBars", { bars: hint.phraseBars });
  return `${name} ${hint.score.toFixed(2)}`;
}

function learnedTitle(candidate) {
  const pattern = candidate.sections.map(section => section.name).join("");
  const bars = candidate.sections.reduce((sum, section) => sum + section.bars, 0);
  return t("form.learned", { pattern, bars });
}

function formTitle(key) {
  if (key === AUTO_FORM) return t(autoSwitch ? "form.auto" : "form.autoManual");
  return key === "learned" ? learnedTitle(learnedForm) : t(`form.${key}`);
}

/**
 * Shows what the automatic form finder is doing: bars collected toward the next milestone,
 * bars left in a manual hold, or the closest unconfirmed candidate. Form changes happen in applyAutoForm at a boundary, not here.
 * 자동 찾기가 지금 하는 일을 보여 준다: 다음 기준까지 모은 마디, 수동 보류의 남은 마디, 문턱에 못 미친 가장 가까운 후보.
 * 구조 변경은 경계에서 applyAutoForm이 한다.
 */
function renderPhraseSearch() {
  const auto = autoFormSelected();
  $("formSearch").hidden = !auto;
  if (!auto) {
    setText("formSearchStatus", "");
    $("formAccept").hidden = true;
    return;
  }
  const { status, phraseBars: length, confidence, pattern, section, held,
    barsCollected = 0, targetBars = 0, holdRemaining = 0, bestHint } = phraseResult;
  const proposal = listening && status === "proposal";
  // With automatic switching off, a candidate waits for the user's accept button.
  // 자동 전환이 꺼져 있으면 후보는 수락 버튼을 누를 때까지 기다린다.
  const manualAccept = proposal && !autoSwitch;
  const current = formTitle(activeForm);
  const args = { current };
  let key;
  if (!listening) {
    key = "form.searchIdle";
  } else if (proposal) {
    key = pattern
      ? (held ? "form.searchSongHeld" : autoSwitch ? "form.searchSongProposal" : "form.searchSongProposalManual")
      : (held ? "form.searchProposalHeld" : autoSwitch ? "form.searchProposal" : "form.searchProposalManual");
    Object.assign(args, { bars: length, strong: confidence >= 0.85 });
    if (pattern === "learned") {
      args.name = learnedTitle(phraseResult.form);
      args.section = section;
    } else if (pattern) {
      args.name = t(pattern === "aaba" ? "form.aaba" : "form.searchBlues");
      args.section = pattern === "aaba" ? section : t("form.searchBarRange", {
        first: (section - 1) * 4 + 1, last: section * 4,
      });
    }
  } else if (status === "manual") {
    key = "form.searchManual";
    args.remaining = holdRemaining;
  } else if (status === "weak") {
    args.collected = barsCollected;
    if (bestHint) {
      key = "form.searchWeakHint";
      args.hint = hintLabel(bestHint);
    } else {
      key = "form.searchWeak";
    }
  } else if (barsCollected >= targetBars) {
    key = "form.searchChecking";
    args.collected = barsCollected;
  } else {
    key = "form.searchCollecting";
    args.collected = barsCollected;
    args.target = targetBars;
  }
  let statusText = t(key, args);
  if (listening && phraseResult.sectionLabel?.label) {
    statusText += ` · ${t(`section.${phraseResult.sectionLabel.label}`)}`;
  }
  if (listening && phraseResult.sectionBoundary?.imminent) {
    statusText += ` · ${t("form.boundaryImminent")}`;
  }
  setText("formSearchStatus", statusText);
  $("formAccept").hidden = !manualAccept;
  if (manualAccept) setText("formAccept", t(pattern ? "form.searchUseSong" : "form.searchAccept", args));
}

function resetPhraseWindow() {
  phraseBars.reset();
  phraseGrid = null;
  phraseResult = phraseEstimator.snapshot();
}

function resetPhraseSearch(hold = 0, { keepSuggestion = false } = {}) {
  if (keepSuggestion) phraseEstimator.softReset(hold);
  else phraseEstimator.reset(hold);
  resetPhraseWindow();
}

function setListenMode(mode) {
  listenMode = pickListenMode(mode);
  if (!phraseEstimator.setMode(listenMode)) return;
  // New thresholds apply from the next bar; the collected history stays.
  // 다음 마디부터 새 문턱을 쓰고, 모아 둔 이력은 남긴다.
  phraseResult = phraseEstimator.snapshot();
  renderPhraseSearch();
}

function renderAutoSwitch() {
  $("autoSwitchEnabled").checked = autoSwitch;
}

/**
 * Turns automatic form switching at a boundary on or off. Off keeps proposals visible
 * and waits for the accept button; the menu label changes so the mode is not hidden.
 * 경계에서의 자동 구조 전환을 켜거나 끈다. 끄면 후보가 화면에 남고 수락 버튼을
 * 기다린다. 모드가 숨지 않도록 구조 메뉴 이름도 바뀐다.
 */
function setAutoSwitch(enabled) {
  autoSwitch = !!enabled;
  saveAutoSwitch(autoSwitch);
  renderAutoSwitch();
  renderFormOptions(pickFormChoice($("form").value, { learned: !!learnedForm }));
  renderPhraseSearch();
  renderState();
}

function setPhraseMode() {
  resetPhraseSearch();
  phraseGeneration++;
  worker.postMessage({ type: "phrase-mode", mode: listening && autoFormSelected() ? phraseGeneration : null });
}

function suppressPhraseSearch() {
  if (!autoFormSelected()) return;
  phraseEstimator.manualCorrection();
  resetPhraseWindow();
  phraseGeneration++;
  worker.postMessage({ type: "phrase-mode", mode: listening ? phraseGeneration : null });
  renderPhraseSearch();
}

function updatePhraseSearch(data) {
  if (!autoFormSelected()) return;
  if (data.silent) {
    resetPhraseSearch();
    return;
  }
  if (!clock.running || !clock.settled) {
    if (phraseGrid) resetPhraseSearch(phraseEstimator.hold, { keepSuggestion: true });
    return;
  }
  if (data.phrase?.mode !== phraseGeneration) return;

  const reliableDownbeat = clock.barLocked || clock.barConfidence >= 0.4;
  const reference = clock.countAt(data.now).index;
  if (phraseGrid) {
    const expected = phraseGrid.time + (reference - phraseGrid.reference) * phraseGrid.period;
    if (clock.barStart !== phraseGrid.barStart || Math.abs(clock.timeOf(reference) - expected) > 0.3 * clock.period) {
      resetPhraseSearch(phraseEstimator.hold, { keepSuggestion: true });
    }
  }
  // Keep the history across a brief confidence dip on the same stable grid.
  // A new grid or a new suggestion still needs a reliable downbeat.
  if (!phraseGrid && !reliableDownbeat) return;
  phraseGrid = { time: clock.timeOf(reference), reference, period: clock.period, barStart: clock.barStart };
  for (const bar of phraseBars.push(data.phrase.frames, clock.timeOf(clock.barStart), clock.period)) {
    const previous = phraseResult;
    phraseResult = phraseEstimator.add(bar, reliableDownbeat);
    if (phraseResult.status === "proposal" &&
        (previous.status !== "proposal" || previous.phraseBars !== phraseResult.phraseBars ||
          previous.pattern !== phraseResult.pattern || previous.section !== phraseResult.section || previous.boundary !== phraseResult.boundary)) {
      telemetry.record("barcount.form.proposal", {
        phraseBars: phraseResult.phraseBars, atBar: phraseResult.atBar, boundary: phraseResult.boundary,
        confidence: round(phraseResult.confidence), pattern: phraseResult.pattern, section: phraseResult.section,
      });
    }
    applyAutoForm();
  }
}

/**
 * Applies a stable, strong-evidence proposal by itself at a boundary
 * (strategy step 2, gated by the v2 rule: no auto switch below 0.80
 * confidence). No accept button, no mid-cycle change. The select stays on
 * "auto" so searching continues and the estimator keeps its history.
 * Manual choices still win: this only runs while auto is selected, and
 * manual hold produces no proposal.
 * 안정되고 근거가 강한 제안을 경계에서 스스로 적용한다(전략 2단계,
 * v2 규칙 게이트: 신뢰도 0.80 미만 자동 전환 금지). 수락 버튼도 코러스
 * 중간 변경도 없다. 선택은 "자동"에 남아 탐색과 추정 이력이 이어진다.
 * 수동 선택이 우선이다: 자동일 때만 돌고 수동 보류 중에는 제안이 없다.
 */
let lastAutoApplied = null;
function applyAutoForm() {
  if (!autoFormSelected() || !shouldAutoApply(phraseResult, { autoSwitch })) return;
  const key = phraseResult.pattern ?? (phraseResult.phraseBars === 8 ? "phrase8" : "phrase12");
  const signature = `${key}:${phraseResult.boundary}:${phraseResult.form?.sections?.map((s) => s.name + s.bars).join("") ?? ""}`;
  if (signature === lastAutoApplied) return;
  lastAutoApplied = signature;
  if (key === "learned") learnedForm = phraseResult.form;
  const selected = key === "learned" ? learnedForm : FORMS[key];
  if (!selected || form === selected) return;
  const previous = activeForm;
  activeForm = key;
  form = selected;
  clock.clearForm();
  buildMap();
  // Event name follows the strategy telemetry table (barcount.form.auto_switch).
  // 이벤트 이름은 전략 텔레메트리 표(barcount.form.auto_switch)를 따른다.
  telemetry.record("barcount.form.auto_switch", {
    form: key, from: previous, atBar: phraseResult.atBar, boundary: phraseResult.boundary,
    confidence: round(phraseResult.confidence),
  });
  renderState();
}

function setMode(next) {
  mode = next;
  renderState();
}

// --- Count ---
// --- 카운트 ---

function buildMap() {
  const named = form.sections.length > 1;
  $("map").replaceChildren(
    ...form.sections.map((section, i) => {
      const box = document.createElement(named ? "button" : "div");
      box.className = "section";
      if (named) {
        box.type = "button";
        const name = document.createElement("b");
        name.textContent = section.name;
        box.append(name);
        box.setAttribute("aria-label", t("map.choose", { name: section.name }));
        bindTimedButton(box, () => markTap(true, i));
      }
      const cells = document.createElement("div");
      cells.className = "cells";
      cells.append(...Array.from({ length: section.bars }, () => document.createElement("i")));
      box.append(cells);
      return box;
    }),
  );
}

function renderMap(place, aligned) {
  $("map").classList.toggle("aligned", aligned);
  [...$("map").children].forEach((box, i) => {
    if (box.tagName === "BUTTON") {
      box.disabled = !place;
      box.setAttribute("aria-pressed", String(aligned && place.index === i));
    }
    // Without a structural anchor, no map position is known.
    // 구조 시작점을 모르면 지도에 위치를 표시하지 않는다.
    const known = !!place && aligned;
    [...box.querySelector(".cells").children].forEach((cell, bar) => {
      const here = known && i === place.index;
      cell.classList.toggle("now", here && bar + 1 === place.shownBar);
      cell.classList.toggle("done", known && (i < place.index || (here && bar + 1 < place.shownBar)));
    });
  });
}

/**
 * Shows the bars left until the next change, or what to do next when that is not known.
 * 다음 전환까지 남은 마디를 보여 주고, 모르면 지금 할 일을 알려 준다.
 */
function renderCue(place, aligned) {
  const known = aligned && place.bars > 0;
  const soon = known && place.barsLeft <= 2;
  if (known) {
    setText("cueText", place.nextIsTop ? t("cue.top", { unit: form.unit }) : t("cue.next", { name: place.next }));
    setText("cueLeft", place.barsLeft === 1 ? t("cue.downbeat") : t("cue.left", { n: place.barsLeft }));
  } else {
    const state = currentState();
    const hint = { counting: form.unit ? "hint.counting" : "hint.free", error: null, unsupported: null }[state];
    setText("cueText", hint === null ? "" : t(hint ?? `hint.${state}`, { unit: form.unit }));
    setText("cueLeft", "");
  }
  $("cue").classList.toggle("known", known);
  $("cue").classList.toggle("soon", soon);
}

function renderCount() {
  const count = listening ? clock.countAt(microphone.time) : null;
  const place = count && locate(form, count.bar);
  const aligned = !!place && clock.formSet;

  const step = count ? danceCount(count) : null;
  const downbeat = count?.beat === 1;
  setText("count", step === null ? "–" : String(step));
  $("barStar").classList.toggle("on", downbeat);
  $("count").classList.toggle("first", downbeat);
  $("count").classList.toggle("idle", !count);
  beatCells.forEach((cell, i) => cell.classList.toggle("on", step === i + 1));
  setText("bar", !place ? "" : aligned && place.bars ? t("bar.of", { bar: place.shownBar, total: place.bars }) : t(form.unit ? "bar.open" : "bar.free", { bar: place.shownBar }));
  renderMap(place, aligned);
  renderCue(place, aligned);
}

function drawFrame() {
  if (!listening) return;
  requestAnimationFrame(drawFrame);
  const count = clock.countAt(microphone.time);
  const key = count ? `${count.bar}.${count.beat}` : "";
  if (key === lastShown) return;
  lastShown = key;
  renderCount();
}

// --- Diagnostics ---
// --- 진단 ---

/**
 * @param {string|{id: string, args?: object}} value Plain text, or a message to translate.
 *   글자 그대로 또는 번역할 문구
 */
function setStat(name, value) {
  stats.set(name, value);
  renderStats();
}

function renderStats() {
  if (!$("settings").open || !$("diagnostics").open) return;
  $("statsEmpty").hidden = stats.size > 1;
  $("stats").replaceChildren(
    ...[...stats].flatMap(([name, value]) => {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = t(`stat.${name}`);
      dd.textContent = typeof value === "string" ? value : t(value.id, value.args);
      return [dt, dd];
    }),
  );
}

// --- Audio input ---
// --- 소리 입력 ---

let levelPeak = 0;
let levelSamples = 0;
let levelDb = null;

function renderLevel() {
  const db = levelDb ?? -70;
  $("level").value = db;
  $("signal").style.setProperty("--level", ((db + 70) / 70).toFixed(3));
  setText("levelText", levelDb === null ? t("level.off") : db <= -70 ? t("level.silent") : db > -0.5 ? t("level.clipping") : `${Math.round(db)} dB`);
}

function onAudio(samples, endFrame) {
  if (needsReset) {
    worker.postMessage({ type: "reset", startSample: endFrame - samples.length });
    needsReset = false;
  }
  for (const s of samples) levelPeak = Math.max(levelPeak, Math.abs(s));
  levelSamples += samples.length;
  if (levelSamples > SAMPLE_RATE / 10 && listening) {
    levelDb = levelPeak > 0 ? Math.max(-70, 20 * Math.log10(levelPeak)) : -70;
    renderLevel();
    levelPeak = 0;
    levelSamples = 0;
  }
  worker.postMessage({ type: "audio", samples }, [samples.buffer]);
}

worker.onmessage = ({ data }) => {
  if (data.type === "ready") {
    modelReady = true;
    engineName = data.engine;
    setStat("model", { id: "value.model", args: { engine: data.engine.toUpperCase() } });
    const reason = unsupportedReason();
    if (reason) setNotice(`error.${reason}`);
    setMode(reason ? "unsupported" : "ready");
  } else if (data.type === "error") {
    console.error(data.message);
    fail(modelReady ? "error.analysis" : `error.${data.code ?? "model"}`);
  } else if (data.type === "analysis" && listening) {
    // Results from before a stop and restart use a different time axis, so discard them.
    // 멈췄다 다시 시작하기 전의 결과는 시간축이 달라 버린다.
    if (data.now > microphone.time + 0.5) return;
    const wasSilent = silent;
    silent = data.silent;
    lastEstimate = data.estimate ?? null;
    if (data.modelMs) lastModelMs = data.modelMs;
    if (data.intervalSeconds != null) lastIntervalSeconds = data.intervalSeconds;
    // About 3 seconds of silence is taken as the end of the song.
    // 3초쯤 조용하면 곡이 끝난 것으로 본다
    if (silent) {
      if (clock.running) clearTapUndo();
      clock.reset("silence");
      drainClockEvents();
      if (!wasSilent) recordSilence(data);
    } else {
      clock.update(data.estimate, data.now);
      drainClockEvents();
      const at = performance.now();
      if (data.estimate && at - lastInferenceLogAt >= INFERENCE_LOG_INTERVAL_MS) {
        lastInferenceLogAt = at;
        recordInference(data);
      }
    }
    if ($("settings").open) renderTelemetry();
    if (data.modelMs) {
      modelTimes.push(data.modelMs);
      if (modelTimes.length > 60) modelTimes.shift();
      const sorted = [...modelTimes].sort((a, b) => a - b);
      const args = { median: Math.round(sorted[sorted.length >> 1]), max: Math.round(sorted.at(-1)) };
      setStat("modelRun", { id: "value.modelRun", args });
      setStat("delay", `${Math.round((microphone.time - data.now) * 1000)} ms`);
    }
    if (data.intervalSeconds != null) setStat("interval", { id: "value.interval", args: { seconds: data.intervalSeconds } });
    setStat("score", data.estimate ? data.estimate.confidence.toFixed(2) : { id: "value.none" });
    setStat("barClarity", clock.running ? clock.barConfidence.toFixed(2) : { id: "value.none" });
    updatePhraseSearch(data);
    renderState();
  }
};
worker.onerror = (event) => {
  console.error(event.message);
  fail(modelReady ? "error.analysis" : "error.model");
};

/**
 * Stops listening and shows the reason, so that an old count never stays on screen.
 * 듣기를 멈추고 이유를 보여 준다. 지난 카운트가 화면에 남지 않게 한다.
 */
async function fail(id, args) {
  if (listening) await stop();
  setNotice(id, args);
  setMode("error");
}

// --- Devices ---
// --- 장치 ---

const latency = (value) => (value == null ? { id: "value.notReported" } : `${Math.round(value * 1000)} ms`);

async function refreshDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const { inputs, outputs } = await listDevices();
  const selected = $("device").value;
  const options = inputs.filter((d) => d.id !== "default").map((d) => new Option(d.label || t("settings.unnamed"), d.id));
  $("device").replaceChildren(new Option(t("settings.default"), ""), ...options);
  if (inputs.some((d) => d.id === selected)) $("device").value = selected;

  if (!listening) return;
  const earbuds = [...new Set([...inputs, ...outputs].map((d) => d.label).filter(looksBluetooth))];
  setStat("earbuds", earbuds.length ? earbuds.join(", ") : { id: "value.notFound" });
  setStat("outputs", outputs.map((d) => d.label).filter(Boolean).join(", ") || { id: "value.notReported" });
  describeInput();
}

function describeInput() {
  const info = microphone.info();
  setStat("microphone", info.label || { id: "settings.unnamed" });
  setStat("sampleRate", info.sampleRate ? `${info.sampleRate} Hz` : { id: "value.notReported" });
  setStat("inputLatency", latency(info.inputLatency));
  setStat("outputLatency", latency(info.outputLatency));
  if (looksBluetooth(info.label)) setNotice("warn.earbudMic");
  else if (info.processing.length) setNotice("warn.processing");
  else setNotice(null);
}

async function keepAwake() {
  if (!listening || document.visibilityState !== "visible" || (wakeLock && !wakeLock.released)) return;
  try {
    wakeLock = await navigator.wakeLock?.request("screen");
  } catch {
    // This can be refused, for example in battery saver mode. The count is not affected.
    // 배터리 절약 모드 등에서는 거절될 수 있다. 카운트에는 영향이 없다.
  }
}

// --- Start and stop ---
// --- 시작과 멈춤 ---

async function start() {
  setNotice(null);
  setMode("requesting");
  previousTapMs = -Infinity;
  clock.reset("start");
  drainClockEvents();
  needsReset = true;
  silent = false;
  lastShown = null;
  try {
    await microphone.start($("device").value, onAudio, () => fail("error.disconnected"));
    listening = true;
    setPhraseMode();
    await refreshDevices();
    keepAwake();
    renderState();
    drawFrame();
  } catch (error) {
    await stop();
    const id = `error.${error.name}`;
    fail(id in LOCALES.en ? id : "error.microphone", { detail: error.message });
  }
}

async function stop() {
  listening = false;
  setPhraseMode();
  clearTapUndo();
  clock.reset("stop");
  drainClockEvents();
  telemetry.flush();
  levelDb = null;
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  await microphone.stop();
  setNotice(null);
  setMode("ready");
  renderLevel();
}

// --- Controls ---
// --- 조작 ---

$("toggle").addEventListener("click", () => {
  if (listening) stop();
  else if (!modelReady) location.reload();
  else start();
});

function correct(action) {
  action();
  renderState();
}

// Each correction is also a ground-truth label: estimated value -> corrected value -> delta.
// 각 보정은 정답 라벨이기도 하다: 추정값 -> 보정값 -> 차이.
function markTap(formSet, section) {
  const nowMs = performance.now();
  if (!listening || isDuplicateTap(nowMs, previousTapMs)) return;
  const bluetooth = $("bluetoothPlayback").checked;
  const tap = compensateTap(clock, microphone.time, bluetooth ? BLUETOOTH_OFFSET_MS : SPEAKER_OFFSET_MS);
  if (!tap) return;
  previousTapMs = nowMs;
  suppressPhraseSearch();
  const before = snapshot();
  const previous = clock.snapshot();
  correct(() => {
    clock.anchorBeat(tap.beatIndex, formSet);
    if (section !== undefined) {
      const precedingBars = form.sections.slice(0, section).reduce((sum, part) => sum + part.bars, 0);
      clock.shiftBars(precedingBars);
    }
  });
  clearTapUndo();
  tapUndo = { clock: previous, expires: nowMs + TAP_UNDO_MS, appliedOffsetMs: tap.appliedOffsetMs };
  tapUndoTimer = setTimeout(clearTapUndo, TAP_UNDO_MS);
  renderTapFeedback();
  recordCorrection(
    formSet ? "barcount.correction.form_start" : "barcount.correction.one",
    formSet ? "formStart" : "firstBeat",
    before,
    { section, bluetooth, nBack: 0, latencyOffsetMs: tap.latencyOffsetMs,
      appliedOffsetMs: tap.appliedOffsetMs, snapBeats: round(tap.snapBeats) },
  );
}

function renderTapFeedback() {
  $("tapFeedback").hidden = !tapUndo;
  setText("tapMessage", tapUndo ? t("adjust.applied", { ms: tapUndo.appliedOffsetMs }) : "");
}

function clearTapUndo() {
  if (!tapUndo) return;
  clearTimeout(tapUndoTimer);
  tapUndo = null;
  renderTapFeedback();
}

function undoTap() {
  if (!tapUndo) return;
  const previous = tapUndo;
  clearTapUndo();
  if (performance.now() >= previous.expires) return;
  previousTapMs = -Infinity;
  correct(() => clock.restore(previous.clock));
}

function correctTiming(event, kind, action) {
  suppressPhraseSearch();
  clearTapUndo();
  const before = snapshot();
  correct(() => {
    action();
    clock.clearForm();
  });
  if (event) recordCorrection(event, kind, before);
}

function nudgeCount(beats, microAdjust) {
  if (!clock.running) return;
  suppressPhraseSearch();
  clearTapUndo();
  const before = snapshot();
  const half = Math.abs(beats) === 0.5;
  correct(() => {
    if (half) clock.shiftAnchorHalf(-Math.sign(beats));
    else clock.shiftBeat(-beats);
  });
  recordCorrection(half ? "barcount.correction.half_shift" : "barcount.correction.form_start",
    half ? "halfShift" : "formStart", before,
    { microAdjust, deltaBeats: beats, deltaMs: Math.round(beats * before.period * 1000) });
}

// This button is pressed in time with the beat, so react on touch, not on release.
// 박에 맞춰 누르는 버튼이므로 손을 뗄 때가 아니라 닿는 순간에 반응한다.
function bindTimedButton(button, action) {
  button.addEventListener("pointerdown", (event) => {
    if (!button.disabled && event.button === 0) action();
  });
  button.addEventListener("click", (event) => {
    // Keyboard and assistive technology activation.
    if (!button.disabled && event.detail === 0) action();
  });
}
bindTimedButton($("one"), () => markTap(false));
bindTimedButton($("formStart"), () => markTap(true));
$("tapUndo").addEventListener("click", undoTap);
document.addEventListener("keydown", (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
  // In a list, typing 1 picks an option.
  // 목록에서 1을 치면 항목을 고르는 것이다.
  if (event.target instanceof Element && event.target.closest("input, select, textarea, [contenteditable], dialog")) return;
  if (event.key === "1") markTap(false);
  if (event.key.toLowerCase() === "u") undoTap();
});

$("swap").addEventListener("click", () => correctTiming("barcount.correction.swap", "swap", () => clock.shiftBeat(2)));
$("back").addEventListener("click", () => nudgeCount(-1, "back1"));
$("forward").addEventListener("click", () => nudgeCount(1, "forward1"));
$("backHalf").addEventListener("click", () => nudgeCount(-0.5, "backHalf"));
$("forwardHalf").addEventListener("click", () => nudgeCount(0.5, "forwardHalf"));
$("slower").addEventListener("click", () =>
  correctTiming("barcount.correction.tempo_half", "tempo", () => clock.scaleTempo(0.5, microphone.time)),
);
$("faster").addEventListener("click", () =>
  correctTiming("barcount.correction.tempo_double", "tempo", () => clock.scaleTempo(2, microphone.time)),
);
$("auto").addEventListener("click", () => {
  suppressPhraseSearch();
  clearTapUndo();
  correct(() => clock.releaseLocks());
});

$("openAdjust").addEventListener("click", () => $("adjust").showModal());
$("openSettings").addEventListener("click", () => {
  $("settings").showModal();
  renderAutoSwitch();
  renderStats();
  renderTelemetry();
});

$("autoSwitchEnabled").addEventListener("change", () => setAutoSwitch($("autoSwitchEnabled").checked));

$("telemetryEnabled").addEventListener("change", () => {
  telemetry.setEnabled($("telemetryEnabled").checked);
  renderTelemetry();
});
$("telemetryDownload").addEventListener("click", downloadTelemetry);
$("telemetryClear").addEventListener("click", () => {
  telemetry.clear();
  renderTelemetry();
});
addEventListener("pagehide", () => telemetry.flush());
for (const sheet of document.querySelectorAll("dialog")) {
  sheet.querySelector("[data-close]").addEventListener("click", () => sheet.close());
  // A press outside the sheet lands on the dialog element itself.
  // 창 바깥을 누르면 dialog 요소 자체가 눌린다.
  sheet.addEventListener("click", (event) => {
    const box = sheet.getBoundingClientRect();
    if (event.target === sheet && event.clientY < box.top) sheet.close();
  });
}
$("diagnostics").addEventListener("toggle", renderStats);

function chooseForm(key) {
  clearTapUndo();
  const selected = key === "learned" ? learnedForm : FORMS[key];
  if (selected && form !== selected) {
    activeForm = key;
    form = selected;
    clock.clearForm();
    buildMap();
  }
  setPhraseMode();
  renderState();
}

function renderFormOptions(selected) {
  const keys = [AUTO_FORM, ...Object.keys(FORMS)];
  if (learnedForm) keys.push("learned");
  $("form").replaceChildren(...keys.map(key => new Option(formTitle(key), key)));
  $("form").value = pickFormChoice(selected, { learned: !!learnedForm });
}

$("form").addEventListener("change", () => chooseForm($("form").value));
// Manual acceptance in the auto finder: shown only when automatic switching is off.
// 자동 찾기의 수동 수락: 자동 전환이 꺼져 있을 때만 보인다.
$("formAccept").addEventListener("click", () => {
  if (!autoFormSelected() || autoSwitch || phraseResult.status !== "proposal") return;
  const key = phraseResult.pattern ?? (phraseResult.phraseBars === 8 ? "phrase8" : "phrase12");
  if (key === "learned") {
    learnedForm = phraseResult.form;
    renderFormOptions(key);
  } else {
    $("form").value = key;
  }
  chooseForm(key);
  $("form").focus();
});
$("listenMode").addEventListener("change", () => {
  setListenMode($("listenMode").value);
  saveListenMode(listenMode);
});
$("device").addEventListener("change", async () => {
  if (!listening) return;
  await stop();
  await start();
});
navigator.mediaDevices?.addEventListener("devicechange", refreshDevices);
document.addEventListener("visibilitychange", keepAwake);

// --- Language ---
// --- 언어 ---

function renderLanguage() {
  translatePage();
  setText("appVersion", t("settings.version", { version: APP_VERSION }));
  renderTapFeedback();
  // The form choice is not saved; a fresh visit starts on automatic detection, and a choice
  // made during the visit stays across a language change because the menu keeps its value.
  // 구조 선택은 저장하지 않는다. 새로 열면 자동 감지로 시작하고, 방문 중 고른 값은
  // 언어를 바꿔도 메뉴가 값을 그대로 가지므로 유지된다.
  const selected = pickFormChoice($("form").value, { learned: !!learnedForm });
  renderFormOptions(selected);
  $("listenMode").replaceChildren(...LISTEN_MODES.map((key) => new Option(t(`mode.${key}`), key)));
  $("listenMode").value = listenMode;
  renderAutoSwitch();
  buildMap();
  renderState();
  renderLevel();
  renderStats();
  renderTelemetry();
  if (notice) setNotice(notice.id, notice.args);
  refreshDevices();
}

$("locale").append(...Object.entries(LOCALE_NAMES).map(([code, name]) => new Option(name, code)));
$("locale").value = initLocale();
$("locale").addEventListener("change", () => {
  setLocale($("locale").value, { save: true });
  renderLanguage();
});

renderLanguage();
