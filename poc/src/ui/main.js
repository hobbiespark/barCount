import { BeatClock } from "../engine/clock.js";
import { FORMS, locate, barsToSection } from "../engine/form.js";
import { SAMPLE_RATE } from "../engine/spectrogram.js";
import { Microphone, listDevices, looksBluetooth, unsupportedReason } from "../io/microphone.js";

const $ = (id) => document.getElementById(id);
const cells = [...$("beats").children];
const correctionButtons = ["one", "back", "swap", "forward", "half", "slower", "faster", "auto"].map($);

const clock = new BeatClock();
let form = FORMS.phrase8;
const microphone = new Microphone();
const worker = new Worker(new URL("../engine/worker.js", import.meta.url), { type: "module" });

let listening = false;
let modelReady = false;
let needsReset = false;
let silent = false;
let wakeLock = null;
let lastShown = "";
const stats = new Map();
const modelTimes = [];

// --- Display ---
// --- 표시 ---

function setStatus(text) {
  if ($("status").textContent !== text) $("status").textContent = text;
}

function setNotice(text) {
  $("notice").textContent = text ?? "";
  $("notice").hidden = !text;
}

function setStat(name, value) {
  stats.set(name, value);
  $("stats").replaceChildren(
    ...[...stats].flatMap(([key, text]) => {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = key;
      dd.textContent = text;
      return [dt, dd];
    }),
  );
}

function buildForm() {
  // All sections in a form have the same length.
  // 한 구조 안의 부분은 길이가 모두 같다
  const bars = form.sections[0]?.bars ?? 0;
  $("bars").replaceChildren(...Array.from({ length: bars }, () => document.createElement("i")));
  const named = form.sections.length > 1;
  $("sections").hidden = !named;
  $("sections").replaceChildren(
    ...(named ? form.sections : []).map((section, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = section.name;
      button.addEventListener("click", () => correct(() => chooseSection(i)));
      return button;
    }),
  );
  lastShown = "";
  renderChange(null);
}

function chooseSection(i) {
  const count = clock.countAt(microphone.time);
  if (count) clock.shiftBars(barsToSection(form, count.bar, i));
}

/**
 * Shows the number of bars left until the next change.
 * 다음 전환까지 남은 마디를 알린다.
 */
function renderChange(place) {
  const known = place && clock.formSet && place.bars > 0;
  const soon = known && place.barsLeft <= 2;
  let text = "";
  if (known) text = place.barsLeft === 1 ? `다음 1에서 ${place.next}` : `${place.barsLeft}마디 뒤 ${place.next}`;
  else if (form.sections.length) text = `${form.unit}의 첫 박에 "지금이 1"을 누르면 전환을 미리 알려 줍니다`;
  if ($("change").textContent !== text) $("change").textContent = text;
  $("change").classList.toggle("hint", !known);
  $("change").classList.toggle("soon", !!soon);
  $("change").classList.toggle("top", !!soon && place.nextIsTop);
  [...$("sections").children].forEach((button, i) => {
    button.disabled = !(listening && clock.running);
    button.setAttribute("aria-pressed", String(!!known && place.index === i));
  });
}

function render() {
  if (!listening) return;
  requestAnimationFrame(render);

  const count = clock.countAt(microphone.time);
  const key = count ? `${count.bar}.${count.beat}` : "";
  if (key === lastShown) return;
  lastShown = key;

  const place = count && locate(form, count.bar);
  $("beats").toggleAttribute("data-idle", !count);
  cells[0].textContent = place ? place.shownBar : 1;
  cells.forEach((cell, i) => cell.classList.toggle("on", count?.beat === i + 1));
  [...$("bars").children].forEach((bar, i) => {
    bar.classList.toggle("done", !!place && i + 1 < place.shownBar);
    bar.classList.toggle("now", !!place && i + 1 === place.shownBar);
  });
  renderChange(place);
}

function renderState() {
  const running = listening && clock.running;
  for (const button of correctionButtons) button.disabled = !running;
  $("bpm").textContent = running ? Math.round(clock.bpm) : "--";
  const locks = [clock.barLocked && "첫 박 고정", clock.tempoLocked && "템포 고정", clock.halfShift && "반 박 옮김"];
  $("lock").textContent = running ? locks.filter(Boolean).join(", ") : "";
  if (!listening) return;
  if (running) setStatus(clock.barConfidence > 0.35 ? "카운트 중" : "카운트 중, 첫 박은 확인이 필요합니다");
  else setStatus(silent ? "소리가 거의 들어오지 않습니다" : "박자를 찾는 중입니다");
}

// --- Audio input ---
// --- 소리 입력 ---

let levelPeak = 0;
let levelSamples = 0;

function onAudio(samples, endFrame) {
  if (needsReset) {
    worker.postMessage({ type: "reset", startSample: endFrame - samples.length });
    needsReset = false;
  }
  for (const s of samples) levelPeak = Math.max(levelPeak, Math.abs(s));
  levelSamples += samples.length;
  if (levelSamples > SAMPLE_RATE / 10) {
    const db = levelPeak > 0 ? Math.max(-70, 20 * Math.log10(levelPeak)) : -70;
    $("level").value = db;
    $("levelText").textContent = db <= -70 ? "무음" : db > -0.5 ? "너무 큼" : `${Math.round(db)} dB`;
    levelPeak = 0;
    levelSamples = 0;
  }
  worker.postMessage({ type: "audio", samples }, [samples.buffer]);
}

worker.onmessage = ({ data }) => {
  if (data.type === "ready") {
    modelReady = true;
    setStat("모델", `Beat This! small, ${data.engine === "gpu" ? "GPU" : "CPU"}에서 실행`);
    const reason = unsupportedReason();
    if (reason) {
      setStatus("사용할 수 없습니다");
      setNotice(reason);
      return;
    }
    $("toggle").disabled = false;
    setStatus("준비됐습니다");
  } else if (data.type === "error") {
    setStatus(modelReady ? "분석 중 오류가 났습니다" : "모델을 불러오지 못했습니다");
    setNotice(data.message);
  } else if (data.type === "analysis" && listening) {
    // Results from before a stop and restart use a different time axis, so discard them.
    // 멈췄다 다시 시작하기 전의 결과는 시간축이 달라 버린다.
    if (data.now > microphone.time + 0.5) return;
    silent = data.silent;
    // About 3 seconds of silence is taken as the end of the song.
    // 3초쯤 조용하면 곡이 끝난 것으로 본다
    if (silent) clock.reset();
    else clock.update(data.estimate, data.now);
    if (data.modelMs) {
      modelTimes.push(data.modelMs);
      if (modelTimes.length > 60) modelTimes.shift();
      const sorted = [...modelTimes].sort((a, b) => a - b);
      setStat("모델 한 번 실행", `가운데값 ${Math.round(sorted[sorted.length >> 1])} ms, 최대 ${Math.round(sorted.at(-1))} ms (목표 500 ms 이내)`);
      setStat("소리에서 결과까지", `${Math.round((microphone.time - data.now) * 1000)} ms`);
    }
    setStat("박 추정 점수", data.estimate ? data.estimate.confidence.toFixed(2) : "없음");
    setStat("첫 박 뚜렷함", clock.running ? clock.barConfidence.toFixed(2) : "없음");
    renderState();
  }
};
worker.onerror = (event) => {
  setStatus("모델을 불러오지 못했습니다");
  setNotice(event.message || "분석 작업자를 시작하지 못했습니다.");
};

// --- Devices ---
// --- 장치 ---

const seconds = (value) => (value == null ? "브라우저가 알려 주지 않음" : `${Math.round(value * 1000)} ms`);

async function refreshDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const { inputs, outputs } = await listDevices();
  const selected = $("device").value;
  const options = inputs.filter((d) => d.id !== "default").map((d) => new Option(d.label, d.id));
  $("device").replaceChildren(new Option("기본 마이크", ""), ...options);
  if (inputs.some((d) => d.id === selected)) $("device").value = selected;

  const earbuds = [...new Set([...inputs, ...outputs].map((d) => d.label).filter(looksBluetooth))];
  if (listening) {
    setStat("연결된 이어폰", earbuds.length ? earbuds.join(", ") : "이름으로는 찾지 못함");
    setStat("소리 출력 장치", outputs.length ? outputs.map((d) => d.label).join(", ") : "브라우저가 알려 주지 않음");
    describeInput();
  }
}

function describeInput() {
  const info = microphone.info();
  setStat("쓰고 있는 마이크", info.label || "이름 없음");
  setStat("마이크 표본 속도", info.sampleRate ? `${info.sampleRate} Hz` : "브라우저가 알려 주지 않음");
  setStat("입력 지연", seconds(info.inputLatency));
  setStat("출력 지연", seconds(info.outputLatency));
  if (looksBluetooth(info.label)) setNotice("이어폰 마이크로 듣고 있습니다. 통화 음질로 바뀌어 정확도가 떨어질 수 있으니 본체 마이크를 골라 주세요.");
  else if (info.processing.length) setNotice("이 기기는 통화용 소리 보정을 끄지 못했습니다. 정확도가 떨어질 수 있습니다.");
  else setNotice(null);
}

async function keepAwake() {
  try {
    if (listening && document.visibilityState === "visible") wakeLock = await navigator.wakeLock?.request("screen");
  } catch {
    // This can be refused, for example in battery saver mode. The count is not affected.
    // 배터리 절약 모드 등에서는 거절될 수 있다. 카운트에는 영향이 없다.
  }
}

// --- Start and stop ---
// --- 시작과 멈춤 ---

const MIC_ERRORS = {
  NotAllowedError: "마이크 사용이 허용되지 않았습니다. 주소 표시줄의 사이트 설정에서 마이크를 허용해 주세요.",
  NotFoundError: "쓸 수 있는 마이크가 없습니다. 마이크를 연결한 뒤 다시 시작해 주세요.",
  NotReadableError: "다른 프로그램이 마이크를 쓰고 있습니다. 그 프로그램을 닫고 다시 시작해 주세요.",
  OverconstrainedError: "고른 마이크를 찾을 수 없습니다. 다른 마이크를 골라 주세요.",
};

async function start() {
  $("toggle").disabled = true;
  setNotice(null);
  setStatus("마이크를 여는 중입니다");
  clock.reset();
  needsReset = true;
  silent = false;
  try {
    await microphone.start($("device").value, onAudio, () => {
      stop();
      setNotice("마이크 연결이 끊겼습니다. 연결을 확인하고 다시 시작해 주세요.");
    });
    listening = true;
    $("toggle").textContent = "멈추기";
    await refreshDevices();
    keepAwake();
    renderState();
    render();
  } catch (error) {
    await stop();
    setStatus("마이크를 열지 못했습니다");
    setNotice(MIC_ERRORS[error.name] ?? `마이크를 열지 못했습니다: ${error.message}`);
  }
  $("toggle").disabled = false;
}

async function stop() {
  listening = false;
  clock.reset();
  lastShown = "";
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  await microphone.stop();
  $("toggle").textContent = "듣기 시작";
  $("beats").toggleAttribute("data-idle", true);
  cells.forEach((cell) => cell.classList.remove("on"));
  cells[0].textContent = 1;
  $("level").value = -70;
  $("levelText").textContent = "꺼짐";
  buildForm();
  renderState();
  setStatus("준비됐습니다");
}

// --- Controls ---
// --- 조작 ---

$("toggle").addEventListener("click", () => (listening ? stop() : start()));

function correct(action) {
  action();
  lastShown = "";
  renderState();
}

// This button is pressed in time with the beat, so react on touch, not on release.
// 박에 맞춰 누르는 버튼이므로 손을 뗄 때가 아니라 닿는 순간에 반응한다.
$("one").addEventListener("pointerdown", () => correct(() => clock.markOne(microphone.time)));
$("one").addEventListener("click", (event) => {
  // Pressed with the keyboard.
  // 키보드로 누른 경우
  if (event.detail === 0) correct(() => clock.markOne(microphone.time));
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "1" || event.repeat || !listening || !clock.running) return;
  correct(() => clock.markOne(microphone.time));
});

$("back").addEventListener("click", () => correct(() => clock.shiftBeat(1)));
$("swap").addEventListener("click", () => correct(() => clock.shiftBeat(2)));
$("forward").addEventListener("click", () => correct(() => clock.shiftBeat(-1)));
$("half").addEventListener("click", () => correct(() => clock.shiftHalf()));
$("slower").addEventListener("click", () => correct(() => clock.scaleTempo(0.5, microphone.time)));
$("faster").addEventListener("click", () => correct(() => clock.scaleTempo(2, microphone.time)));
$("auto").addEventListener("click", () => correct(() => clock.releaseLocks()));

$("form").append(...Object.entries(FORMS).map(([key, { label }]) => new Option(label, key)));
$("form").addEventListener("change", () => {
  form = FORMS[$("form").value];
  buildForm();
});
$("device").addEventListener("change", async () => {
  if (!listening) return;
  await stop();
  await start();
});
navigator.mediaDevices?.addEventListener("devicechange", refreshDevices);
document.addEventListener("visibilitychange", keepAwake);

buildForm();
