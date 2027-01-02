# Phrase and form detection, and BPM-based start-tap compensation strategy / 프레이즈·송폼 자동 감지와 BPM 기반 시작 탭 역산 보정 전략

- Date / 날짜: 2026-12-31
- Target / 대상: [hobbiespark/barCount](https://github.com/hobbiespark/barCount), POC web page (`poc/`)
- Status / 상태: Design proposal. No code is changed by this document; P1–P3 are implemented in follow-up PRs. / 설계안. 이 문서로 코드는 바뀌지 않으며 P1~P3는 후속 PR에서 구현한다.
- Related / 관련 문서: [project summary](summary.md), [adaptive tracing and tuning log](adaptive-tracing.md), [UI strategy v2](ui-ux-strategy-v2.md), [UI benchmark and implementation](ui-ux-implementation.md)
- 작성: Pickle (에밀리) · 2026-12-31 KST

## 1. Background and goals / 배경 및 목표

### 1.1 What the POC does now / 지금 POC가 하는 일

The count pipeline is `microphone (poc/src/io) → mel spectrogram (src/engine/spectrogram.js) → Beat This! small via worker (src/engine/worker.js, tracker.js, estimate.js, 0.5 s cadence, 0.25 s after settling) → BeatClock (src/engine/clock.js) → song form (src/engine/form.js) → screen (src/ui/main.js)`. All times are seconds on the captured audio timeline; the screen and the counts read only the clock. The model reports beats and beat-1 probabilities, so the form is **not** read from the audio: the user picks a form in `#form` and anchors its start with a button.

카운트 흐름은 `마이크(poc/src/io) → 멜 스펙트로그램(src/engine/spectrogram.js) → 워커에서 Beat This! small(src/engine/worker.js, tracker.js, estimate.js, 기본 0.5초 간격, 안정화 뒤 0.25초) → 박 시계(src/engine/clock.js) → 곡의 구조(src/engine/form.js) → 화면(src/ui/main.js)`입니다. 모든 시각은 입력 소리 시간축의 초이며 화면과 카운트는 시계만 봅니다. 모델은 박과 첫 박 확률만 알려 주므로 구조를 소리에서 스스로 알아내지 않고, 사용자가 `#form`에서 구조를 고르고 버튼으로 시작점을 맞춥니다.

The current limits are:

- **Manual form only**: `FORMS` in `form.js` already defines `phrase8` (8 bars), `aaba` (A1/A2/B/A3, 8 bars each, 32 bars = 128 beats), `blues12` (12 bars = 48 beats), `phrase4`, `phrase16` and `none`. `locate(form, bar)` shows the section and bars left, but nothing proposes *which* form or *when* section B starts. Intros, interludes and repeats make the notice drift (summary §6).
- **Late taps**: `#one` ("Beat 1"), `#formStart` ("Phrase start" / "Chorus start", shown while `form.unit` is non-empty) and the A1/A2/B/A3 map buttons call `clock.markOne(microphone.time, …)`, and `markOne` takes `Math.round(clock.indexAt(time))` — the raw tap instant. A person hears a beat, decides, and presses: roughly 150–350 ms later; Bluetooth output adds ~300 ms on top (summary §3). At 140 BPM that is already 0.6–0.8 beat, at 180 BPM 0.75–1.65 beats, so even the nearest-beat rounding lands on beat 2 (or later) instead of the beat the user meant. The anchor then stays systematically late.
- **No "new phrase start" wording**: the button exists as `#formStart`; the phrase unit label is `action.formStart` ("프레이즈 시작" / "Phrase start"). This document calls the compensated action `새 프레이즈 시작` / "New phrase start" (chorus unit: `새 코러스 시작` / "New chorus start") and keeps the same DOM node and code path.

지금의 한계는 다음과 같습니다.

- **수동 구조만 가능**: `form.js`의 `FORMS`에 `phrase8`(8마디), `aaba`(A1/A2/B/A3 각 8마디, 32마디=128박), `blues12`(12마디=48박), `phrase4`, `phrase16`, `none`이 이미 있습니다. `locate(form, bar)`는 구간과 남은 마디를 보여 주지만, 어떤 구조인지, B가 언제 시작하는지는 제안하지 않습니다. 전주·간주·반복에서 예고가 어긋납니다(종합 정리 §6).
- **누른 순간이 늦음**: `#one`("첫 박"), `#formStart`("프레이즈 시작"/"코러스 시작", `form.unit`이 있을 때 표시), A1/A2/B/A3 구조 지도 버튼은 `clock.markOne(microphone.time, …)`을 부르고, `markOne`은 누른 순간을 `Math.round(clock.indexAt(time))`로 가까운 박에 붙입니다. 사람은 박을 듣고 → 판단하고 → 누르기까지 보통 150~350 ms가 걸리고, Bluetooth 출력은 여기에 약 300 ms를 더합니다(종합 정리 §3). 140 BPM이면 이미 0.6~0.8박, 180 BPM이면 0.75~1.65박이라, 가장 가까운 박에 붙이더라도 의도한 박이 아니라 2박(또는 그 뒤)에 붙습니다. 그 뒤 카운트는 계속 그만큼 밀립니다.
- **"새 프레이즈 시작" 문구 없음**: 버튼은 `#formStart`로 있고 문구는 `action.formStart`("프레이즈 시작"/"Phrase start")입니다. 이 문서는 보정된 동작을 `새 프레이즈 시작`(코러스 단위는 `새 코러스 시작`)이라 부르며, DOM 노드와 코드 경로는 그대로 씁니다.

### 1.2 Goals / 목표

1. **G1 — Count hierarchy**: `Beat (1 beat)` → `8-count (2 bars of 4/4, 8 beats)` → `Phrase (4 × 8-count = 32 beats = 8 bars; 12 bars for blues)` → `Chorus / Form (32-bar AABA = 128 beats, ABAC, 12-bar blues = 48 beats)`.
2. **G2 — Form that listens first, then proposes**: detect phrase length and section pattern (AABA, 12-bar blues, ABAC) from cheap on-device features, show proposals with a confidence level, and never move the count on weak evidence.
3. **G3 — `새 프레이즈 시작` lands on the intended beat**: back-calculate the start from the tap using BPM and a latency offset (reaction + listening path), snap to the beat grid, allow ±0.5/±1 beat micro-adjustment, learn the personal offset from repeated taps, and offer a 3 s Undo.
4. **G4 — The user always wins**: any manual setting (`첫 박`, `새 프레이즈 시작`, section buttons, form select, Adjust) overrides automatic inference and suppresses auto-switching for a cool-down. Audio stays on the device; the opt-in tuning log keeps the HobbiesPark Schema v1 envelope, enum/number-only payloads and no audio.

1. **G1 — 카운트 계층**: `박(1 beat)` → `8카운트(4/4 2마디, 8박)` → `프레이즈(4×8카운트=32박=8마디, 블루스는 12마디)` → `코러스/송폼(32마디 AABA=128박, ABAC, 12마디 블루스=48박)`.
2. **G2 — 먼저 듣고 제안하는 구조**: 값싼 기기 내 특징으로 프레이즈 길이와 구간 패턴(AABA, 12마디 블루스, ABAC)을 감지해 신뢰도와 함께 제안하고, 근거가 약하면 카운트를 옮기지 않는다.
3. **G3 — `새 프레이즈 시작`이 의도한 박에 붙는다**: 누른 시각에서 BPM과 지연 오프셋(인지 지연 + 듣는 경로 지연)을 빼 앞부분을 역산해 박 격자에 스냅하고, ±0.5/±1박 미세조정, 반복 탭으로 개인 오프셋 학습, 3초 Undo를 제공한다.
4. **G4 — 사용자가 항상 우선**: 수동 조작(`첫 박`, `새 프레이즈 시작`, 구간 버튼, 구조 선택, 보정)은 자동 추정을 덮어쓰고 일정 구간 자동 전환을 막는다. 소리는 기기 안에서만 다루고, 옵트인 조정 기록은 HobbiesPark Schema v1 봉투와 숫자·enum 값만 쓰며 소리를 담지 않는다.

## 2. Phrase and song-form detection / 프레이즈·송폼 자동 감지

### 2.1 Hierarchy / 계층 구조

| Level / 계층 | Unit / 단위 | Length in 4/4 / 4/4에서 길이 | Where it connects / 연결 지점 |
| --- | --- | --- | --- |
| Beat / 박 | 1 beat | 60 / BPM s (110 BPM 545 ms, 140 BPM 429 ms, 180 BPM 333 ms) | `BeatClock.period`, `timeOf(index)`, `indexAt(time)`, `countAt(time).beat` (1–4) |
| Bar / 마디 | 4 beats | 4 beats; `barStart` marks beat 1 | `BeatClock.barStart`, `countAt(time).bar`, `barLocked` |
| 8-count | 2 bars | 8 beats (dancer's 8-count) | New grouping in the form layer; relation `barIn8 = mod(bar, 2)`. Not in `form.js` today |
| Phrase / 프레이즈 | 4 × 8-count | 32 beats = 8 bars (default swing); 12 bars for blues | `FORMS.phrase8` / `FORMS.phrase4` / `FORMS.phrase16` / `FORMS.blues12` |
| Chorus / form / 코러스·송폼 | sections | AABA = 4 × 8 bars = 32 bars = 128 beats; 12-bar blues = 48 beats; ABAC = 32 bars | `FORMS.aaba` (A1, A2, B, A3), `locate(form, bar)`, `barsToSection(form, bar, target)` |

At 140 BPM one 32-bar AABA chorus lasts about 55 s (about 43 s at 180 BPM, 70 s at 110 BPM), and a 12-bar blues chorus about 21 s. The estimator therefore needs a 32–48-bar memory, not a 10 s audio window.

140 BPM에서 32마디 AABA 코러스는 약 55초(180 BPM 약 43초, 110 BPM 약 70초), 12마디 블루스 코러스는 약 21초입니다. 따라서 구조 추정기는 10초 소리 창이 아니라 32~48마디 분량의 요약 기억이 필요합니다.

### 2.2 Signals: cheap enough to run in the browser / 브라우저에서 바로 돌릴 만큼 가벼운 신호

All signals are derived from the mel frames `RollingSpectrogram` already computes (22,050 Hz, FFT 1024, hop 441 = 50 frames/s, 128 linear mel bands, `src/engine/spectrogram.js`). No new model, no network. Per frame, compute three small vectors and aggregate them per beat and per bar:

- **Band energy**: low (< 250 Hz, kick and bass), mid (250–2000 Hz), high (> 2 kHz, cymbals, brass). Map mel bands to frequency once from the filter-bank centre frequencies (roughly the lowest 10–12 mel bands are below 250 Hz).
- **Spectral flux**: positive sum of frame-to-frame log-mel difference = onset strength; from it, per-beat accent (onset energy on beat 1 vs beat 3 vs weak beats) and onset density.
- **Chroma**: fold mel bands in 55–2000 Hz onto 12 pitch classes; average per bar. Chroma similarity is what separates an A block (same changes) from a B block (different harmony).

모든 신호는 `RollingSpectrogram`이 이미 계산하는 멜 프레임(22,050 Hz, FFT 1024, 홉 441=초당 50프레임, 128개 선형 멜 밴드, `src/engine/spectrogram.js`)에서 나옵니다. 새 모델도 네트워크도 쓰지 않습니다. 프레임마다 세 가지 작은 벡터를 만들고 박·마디 단위로 모읍니다.

- **대역 에너지**: 저역(<250 Hz, 킥·베이스), 중역(250~2000 Hz), 고역(>2 kHz, 심벌·브라스). 멜 밴드는 필터뱅크 중심 주파수로 한 번만 대역에 매핑한다(대략 아래 10~12개 멜 밴드가 250 Hz 아래).
- **스펙트럴 플럭스**: 프레임 간 로그 멜 차이의 양수 합 = 온셋 강도. 여기서 박별 악센트(1박 vs 3박 vs 약박의 온셋 에너지)와 온셋 밀도를 구한다.
- **크로마**: 55~2000 Hz의 멜 밴드를 12개 음정 클래스로 접어 마디별로 평균한다. A 블록(같은 코드 진행)과 B 블록(다른 화성)을 가르는 것이 크로마 유사도이다.

Detection signals and how each is used:

| Signal / 신호 | What it measures / 재는 것 | Use / 쓰임 |
| --- | --- | --- |
| Beat/bar accent energy / 박·마디 악센트 에너지 | low-band and flux peaks at beat 1 and beat 3 | Confirms a stable bar grid and 8-count grouping; rejects candidates when beat 1 itself is unclear (`barLocked` false or `barConfidence` low) / 마디 격자와 8카운트 묶음을 확인하고, 첫 박이 불확실하면 후보를 버림 |
| Harmonic self-similarity (SSM) / 화성 자기유사도 | bar-level chroma cosine similarity over the last 32–48 bars; 8-bar block similarity (A1 vs A2 vs B vs A3) | Template scores for AABA (`A A B A`), ABAC (`A B A C`) and 12-bar blues; picks phrase length by autocorrelation at lags 4, 8, 12, 16 bars / AABA·ABAC·12마디 블루스 템플릿 점수, 4·8·12·16마디 지연 자기상관으로 프레이즈 길이 선택 |
| Novelty / 새로움 | Foote checkerboard kernel (width 4–8 bars) along the SSM diagonal | Candidate section boundaries at bar lines / 마디 경계 후보 |
| Low-band drop / break / 저역 감소·브레이크 | bar low-band energy ratio vs trailing median < 0.6, or onset density drops for a bar | Bridge or break cue (drum break, bass stop) / 브릿지·브레이크 단서(드럼 브레이크, 베이스 정지) |
| Bridge spectral difference / 브릿지 스펙트럴 차이 | high-band ratio, chroma centroid shift and novelty against the A blocks | Labels a contrasting block as B (or C) / 대비되는 블록을 B(또는 C)로 표시 |

The computation is per bar, not per frame: a 32 × 32 SSM and block comparisons cost well under 1 ms in JS; feature extraction is 128-value sums and a 12-bin fold per frame (50/s), a negligible share of the 170 ms GPU / 470 ms CPU inference. Target: < 5 ms per bar, < 2 % of the inference budget.

계산은 프레임이 아니라 마디마다 합니다. 32×32 SSM과 블록 비교는 JS에서 1 ms도 안 걸리고, 특징 추출은 프레임당 128값 합과 12칸 접기(초당 50번)라 GPU 170 ms / CPU 470 ms 추론에 비하면 무시할 수 있습니다. 목표: 마디당 5 ms 미만, 추론 예산의 2% 미만.

### 2.3 Transition rules and false-positive guard / 전환 규칙과 오탐 방지

Detection is a small state machine that only ever proposes at a predicted downbeat. It never edits `anchorTime`, `period` or `barStart` — beat phase and form alignment stay separate, as fixed in [UI benchmark and implementation](ui-ux-implementation.md).

감지는 예측된 첫 박에서만 제안하는 작은 상태 기계입니다. `anchorTime`, `period`, `barStart`는 절대 건드리지 않습니다. 박 위상과 구조 정렬은 [UI 구현과 근거 감사](ui-ux-implementation.md)에서 정한 대로 분리합니다.

| Rule / 규칙 | Value / 값 | Effect / 동작 |
| --- | --- | --- |
| Evaluation point / 평가 시점 | Predicted beat 1 only (`clock.timeOf(barStart + bar × 4)`), and only while the clock is settled and beat 1 is clear / 예측된 1박에서만, 시계가 안정화되고 첫 박이 뚜렷할 때만 | No mid-bar candidate; no proposal while `barConfidence` is low and `barLocked` is false / 마디 중간 후보 없음, 첫 박 불확실 땐 제안 없음 |
| Minimum history / 최소 이력 | Phrase: 8 bars (12 for blues); sections: 32 bars (one chorus) | `collecting` state shows "Auto form: listening…" but proposes nothing / 수집 중에는 안내만 표시 |
| Proposal gate / 제안 기준 | confidence ≥ 0.65 on 2 consecutive bar evaluations / 연속 2마디 평가에서 신뢰도 0.65 이상 | Emits `barcount.form.proposal` and shows the weak-until-confirmed chip / 제안 이벤트와 확인 전 칩 표시 |
| Auto-switch gate (only if enabled) / 자동 전환 기준(켠 경우만) | confidence ≥ 0.80 for 2 more bars; boundary is a bar line and a multiple of 2 bars (8-count) from the current anchor; section boundary a multiple of the phrase length | Switch takes effect at the next predicted beat 1, never mid-bar / 다음 예측 1박에서만 적용, 마디 중간 전환 금지 |
| Boundary snap / 경계 스냅 | Candidate boundary rounded to a bar line; if it falls mid-bar or off the 8-count grid, defer one bar | Digits never jump in the middle of a bar or 8-count / 마디·8카운트 중간에 숫자가 튀지 않음 |
| Low confidence / 낮은 신뢰도 | `< 0.65`, or two candidate patterns within 0.10 of each other | Show `자동 추정(약함)` / "Auto (weak)"; keep the current form; no jump / 현재 구조 유지, 점프 없음 |
| Manual override / 수동 우선 | `첫 박`, `새 프레이즈 시작`, section buttons, form select change | `formSet`/`barLocked` set or form cleared; auto proposals suppressed for a cool-down of one chorus (32 bars) or until a manual re-anchor / `formSet`·`barLocked` 설정 또는 구조 해제, 한 코러스(32마디) 동안 자동 제안 억제 |
| Same-bar guard / 같은 마디 보호 | After any auto switch or manual anchor, ignore proposals for the next 4 bars | No flip-flopping around a boundary / 경계에서 왔다 갔다 하지 않음 |
| Confidence / 신뢰도 | 0–1 from template margin (best vs second-best section score) × novelty strength; not a probability claim / 템플릿 차이(최고 vs 차선 구간 점수) × 새로움 강도. 확률 주장 아님 | Shown only as a level (weak / likely / strong), not as a fake percentage / 약함·유력·확실 단계로만 표시 |

Swing default priors: 8-bar phrases (Lindy Hop, Balboa per summary §3), 12-bar blues for the blues/boogie-woogie form. A switch between phrase lengths also waits for the high-confidence gate and a bar line, so a 12-bar blues counted as 8-bar phrases never jumps mid-chorus.

스윙 기본값은 8마디 프레이즈(종합 정리 §3의 린디합·발보아), 블루스·부기우기는 12마디입니다. 프레이즈 길이 변경도 높은 신뢰도 기준과 마디 선을 기다리므로, 12마디 블루스를 8마디로 세다가도 코러스 중간에 튀지 않습니다.

## 3. `새 프레이즈 시작` — BPM-based back-calculation compensation / `새 프레이즈 시작` — BPM 기반 앞부분 시작 역산 보정

### 3.1 Problem: the tap always arrives late / 문제: 누른 순간은 항상 늦다

A tap is an event on the wall clock; the clock lives on the captured-audio timeline. Four delays sit between the musical beat and the tap the app receives:

1. **Human reaction** (`L_human`): hear the beat → recognise the phrase start → move the thumb. Typically ~150–250 ms for a simple reaction, ~200–350 ms when the user is also deciding "this is the phrase start".
2. **Listening-path delay** (`L_out`): the speaker is next to the microphone (near 0 ms added), but Bluetooth earbuds deliver sound ~300 ms late (summary §3). `looksBluetooth()` in `src/io/microphone.js` already detects Bluetooth devices from their labels.
3. **Input / audio-context delay** (`L_in`): `microphone.time` is `AudioContext.currentTime`; the browser's capture path can hold the sound slightly before it reaches the time axis (diagnostic `stat.inputLatency`, `stat.outputLatency`).
4. **Display delay** (only if the user taps to the screen): measured 0.03–0.06 s (summary §5).

누른 순간은 벽시계의 사건이고, 시계는 입력 소리 시간축 위에 있습니다. 음악의 박과 앱이 받는 탭 사이에는 네 가지 지연이 있습니다.

1. **인지 지연(`L_human`)**: 박을 듣고 → 프레이즈 시작을 알아보고 → 엄지를 움직이기까지. 단순 반응은 보통 150~250 ms, "지금이 프레이즈 시작"까지 판단하면 200~350 ms.
2. **듣는 경로 지연(`L_out`)**: 스피커가 마이크 옆이면 거의 0 ms지만, Bluetooth 이어폰은 소리를 약 300 ms 늦게 들려줍니다(종합 정리 §3). `src/io/microphone.js`의 `looksBluetooth()`가 이미 장치 이름으로 Bluetooth를 알아봅니다.
3. **입력·오디오 컨텍스트 지연(`L_in`)**: `microphone.time`은 `AudioContext.currentTime`이라 브라우저 입력 경로가 소리를 시간축에 올리기 전까지 약간 붙들 수 있습니다(진단의 `stat.inputLatency`, `stat.outputLatency`).
4. **화면 지연**(화면을 보고 누를 때만): 실측 0.03~0.06초(종합 정리 §5).

What the current code does: `markOne(time)` with `time = microphone.time` at `pointerdown`, then `this.barStart = Math.round(this.indexAt(time))`. It snaps to the nearest beat, so it corrects any constant *display* mismatch, but it has no notion of `L_human` or `L_out`. When `(L_human + L_out)` exceeds half a beat (272 ms at 110 BPM, 214 ms at 140 BPM, 167 ms at 180 BPM), rounding picks the **next** beat. With Bluetooth at 180 BPM, 550 ms is 1.65 beats, so the anchor lands 1–2 beats late.

지금 코드는 `pointerdown` 때 `markOne(microphone.time)`을 부르고 `barStart = Math.round(clock.indexAt(time))`로 가장 가까운 박에 붙입니다. 일정한 *화면* 어긋남은 고치지만 `L_human`·`L_out` 개념이 없습니다. `(L_human + L_out)`이 반 박(110 BPM 272 ms, 140 BPM 214 ms, 180 BPM 167 ms)을 넘으면 반올림이 **다음** 박을 고릅니다. 180 BPM에서 Bluetooth까지 쓰면 550 ms가 1.65박이라 1~2박 늦게 붙습니다.

### 3.2 Formula and per-BPM policy / 수식과 BPM별 정책

```
t_tap        = audio-timeline time of the pointerdown event (microphone.time, or lastChunkEnd + (event.timeStamp − lastChunkWall)/1000)
L            = latency_offset_ms / 1000            // reaction + listening path + capture path; learned per device
corrected    = t_tap − L − n_back × (60000 / BPM)  // same as t_tap − L − n_back × period
u            = clock.indexAt(corrected)            // fractional beat index on the clock grid
k            = Math.round(u)                       // intended beat, snapped to the beat grid
t_start      = clock.timeOf(k)                     // anchor target for 새 프레이즈 시작
```

`n_back` defaults to 0 because `L` already removes the late bias; the manual micro-adjustment (`−1박`, `−0.5박`, `+0.5박`, `+1박`) adds to `n_back` in half-beat steps (equivalently calls `shiftBeat(±1)` / `shiftHalf()` after anchoring). Snapping to the clock grid (`k = round(u)`) rather than to a free time keeps the anchor exactly on the beat the count already uses. Because the human error is one-sided (late, not early), the compensated `u` sits slightly above `k` (e.g. `k + 0.1`), which still rounds to `k`; if the user is consistently far off, repeated taps learn a better `L` (3.3).

`n_back`의 기본값은 0입니다. `L`이 늦은 편향을 이미 걷어 내기 때문입니다. 수동 미세조정(`−1박`, `−0.5박`, `+0.5박`, `+1박`)은 반 박 단위로 `n_back`을 더합니다(같은 효과: 기준을 잡은 뒤 `shiftBeat(±1)` / `shiftHalf()` 호출). 자유 시각이 아니라 시계 격자에 붙이므로(`k = round(u)`) 카운트가 쓰는 바로 그 박 위에 기준이 섭니다. 사람의 오차는 한쪽(늦음)으로만 쏠리므로 보정한 `u`는 대개 `k`보다 조금 위(예: `k + 0.1`)이고 그래도 `k`로 반올림됩니다. 늘 크게 어긋나면 반복 탭이 더 나은 `L`을 학습합니다(3.3).

Per-BPM behaviour with `L = 250 ms` (no Bluetooth) and with Bluetooth (`+300 ms`, `L = 550 ms`):

| Tempo / 템포 | 1 beat / 1박 | `L = 250 ms` in beats / 박 | Result without compensation / 보정 없을 때 | With `L = 250 ms` / 보정 후 | With Bluetooth (`L = 550 ms`) / Bluetooth 포함 |
| --- | --- | --- | --- | --- | --- |
| 110 BPM | 545 ms | 0.46 | rounds to the intended beat only if `L_human` ≤ 250 ms; 300 ms → 0.55 beat → next beat | `u ≈ k + 0.0–0.2` → `k` | 550 ms = 1.01 beat: subtract 1 beat (`n_back` effect) → `k` |
| 140 BPM | 429 ms | 0.58 | rounding overshoots to beat +1 | `u ≈ k + 0.0–0.3` → `k` | 550 ms = 1.28 beat → `k` |
| 180 BPM | 333 ms | 0.75 | taps land on beat 2 (0.75 beat late); with 300 ms reaction on beat 2–3 | `u ≈ k + 0.0–0.4` → `k` | 550 ms = 1.65 beat → `k` after subtracting `L` |

Policy / 정책:

- **Default `L`**: `250 ms` for the device speaker path; when the output is Bluetooth (`looksBluetooth` on the outputs or a "Bluetooth earbuds" toggle in Settings), add `300 ms` → effective `550 ms`. A learned personal offset, when present, replaces the default for that device class.
- **Slow songs (≤ 120 BPM)**: with `L = 250 ms` the compensation is ~0.4–0.46 beat; snap to the nearest previous beat. If a user taps early (rare), the raw `round` is at most one beat off and the micro buttons fix it.
- **Fast songs (≥ 170 BPM)**: the reaction alone is 0.5–1 beat; never rely on rounding the raw tap. Subtract `L` (or `n_back = 1` when untrained), then snap. `−1박`/`−0.5박` in Adjust correct a residual one-beat bias without re-training.
- **No running clock**: the compensation needs `clock.period`; while the clock is not running the button stays disabled as today (`correctionButtons` disabled). Optional later: 4 taps act as Tap Tempo to start the clock.

- **기본 `L`**: 기기 스피커 경로는 `250 ms`. 출력이 Bluetooth면(`looksBluetooth` 또는 설정의 "Bluetooth 이어폰" 토글) `300 ms`를 더해 실효 `550 ms`. 학습된 개인 오프셋이 있으면 그 장치 종류에 대해 기본값을 대신한다.
- **느린 곡(≤120 BPM)**: `L = 250 ms`면 보정량은 약 0.4~0.46박이므로 가장 가까운 이전 박에 스냅한다. 사용자가 일찍 누르는 드문 경우 원래 `round`가 많아야 1박 어긋나고 미세 버튼으로 고친다.
- **빠른 곡(≥170 BPM)**: 인지 지연만으로 0.5~1박이다. 누른 순간을 반올림해 믿지 말고 `L`을 빼고(학습 전이면 `n_back = 1`) 스냅한다. 남은 1박 편향은 보정 창의 `−1박`/`−0.5박`으로 다시 학습하지 않고 고친다.
- **시계가 돌지 않을 때**: 보정에는 `clock.period`가 필요하므로 지금처럼 시계가 없으면 버튼을 비활성으로 둔다(`correctionButtons`). 나중에 선택 사항으로 4번 탭을 Tap Tempo로 삼아 시계를 시작할 수 있다.

### 3.3 UX, learning and safety / UX·학습·안전장치

- **No backward jump**: after anchoring, render `countAt(microphone.time)` from the corrected grid immediately. If the corrected start is 2 beats in the past, the screen simply continues `2 → 3`; it never rewinds. Show a short badge for ~1.5 s with the applied amount, e.g. `보정 −210 ms` / `Adjusted −210 ms`.
- **Micro-adjust in Adjust**: add `−0.5박` / `+0.5박` next to the existing `−1박` / `+1박` (`shiftHalf`, `shiftBeat`) and record them as correction labels (`barcount.correction.half_shift`, and a new `barcount.correction.form_start` variant with `microAdjust: "back1" | "backHalf" | "forwardHalf" | "forward1"`).
- **Learning from repeated taps**: keep consecutive taps within 3 s in a small buffer. Debounce double taps (< 120 ms apart → keep the first). When taps arrive roughly a beat or a bar apart (|Δ − m × period| < 0.25 period, m = 1..4), treat the circular residual `r = wrap(t_tap − t_grid)` as samples of the late bias: after 3 samples, update the stored `latencyOffsetMs` with the median, clamped to 0–700 ms. Storage: `localStorage` key `hp:barcount:tapOffset:v1` → `{ offsetMs, bluetoothOffsetMs, samples, updatedAt }` (numbers only; no device names). Reuse the existing `hp:` prefix convention from `logger.js`.
- **Undo**: before any anchor change save `{ anchorTime, anchorIndex, period, barStart, barLocked, formSet, halfShift, formKey, section }`; keep it for 3 s (`UNDO_WINDOW_MS = 3000`). A small toast offers `되돌리기` / "Undo" (and keyboard `U`); expiry or any other correction drops the snapshot. `BeatClock` gets `snapshot()` / `restore(state)` for this.
- **Copy**: keep `#formStart` as the single button. Change `action.formStart` to `새 프레이즈 시작` / "New phrase start" (chorus unit `새 코러스 시작` / "New chorus start"); keep `action.one` as `첫 박` / "Beat 1". Apply the same compensation to `첫 박` and the A1/A2/B/A3 map buttons (`chooseSection(i)`, currently `markOne` + `shiftBars`) so every tap-based anchor shares one rule.
- **Badge and status copy (new i18n keys)**: `adjust.applied`, `adjust.undo`, `adjust.backHalf`, `adjust.forwardHalf`, `stat.tapOffset`, `form.autoWeak` ("자동 추정(약함)" / "Auto (weak)"), `form.autoListening` ("구조를 듣는 중" / "Listening for the form").

- **뒤로 점프하지 않음**: 기준을 잡은 뒤 고친 격자로 `countAt(microphone.time)`을 바로 그린다. 고친 시작점이 2박 전이면 화면은 그냥 `2 → 3`으로 이어진다. 되감지 않는다. 적용량을 약 1.5초 배지로 보여 준다(예: `보정 −210 ms`).
- **보정 창의 미세조정**: 기존 `−1박`/`+1박`(`shiftHalf`, `shiftBeat`) 옆에 `−0.5박`/`+0.5박`을 더하고 보정 라벨로 기록한다(`barcount.correction.half_shift`, 그리고 `microAdjust: "back1" | "backHalf" | "forwardHalf" | "forward1"`를 담은 `barcount.correction.form_start` 변형).
- **반복 탭 학습**: 3초 안의 연속 탭을 작은 버퍼에 모은다. 더블탭(120 ms 미만)은 디바운스해 첫 탭만 쓴다. 탭이 대략 1박이나 1마디 간격(|Δ − m × period| < 0.25 period, m = 1..4)으로 들어오면 원형 잔차 `r = wrap(t_tap − t_grid)`을 늦은 편향 표본으로 보고, 3개가 모이면 중앙값으로 저장 `latencyOffsetMs`를 고친다(0~700 ms로 제한). 저장: `localStorage` 키 `hp:barcount:tapOffset:v1` → `{ offsetMs, bluetoothOffsetMs, samples, updatedAt }`(숫자만, 장치 이름 없음). `logger.js`의 `hp:` 접두사 규칙을 따른다.
- **Undo**: 기준을 바꾸기 전에 `{ anchorTime, anchorIndex, period, barStart, barLocked, formSet, halfShift, formKey, section }`을 저장하고 3초(`UNDO_WINDOW_MS = 3000`) 동안 유지한다. 작은 토스트에 `되돌리기`(키보드 `U`)를 두고, 시간이 지나거나 다른 보정이 오면 스냅샷을 버린다. 이를 위해 `BeatClock`에 `snapshot()`/`restore(state)`를 더한다.
- **문구**: `#formStart` 버튼 하나를 유지한다. `action.formStart`를 `새 프레이즈 시작`(코러스 단위 `새 코러스 시작`)으로 바꾸고 `action.one`은 `첫 박` 그대로 둔다. `첫 박`과 A1/A2/B/A3 지도 버튼(`chooseSection(i)`, 지금은 `markOne` + `shiftBars`)에도 같은 보정을 적용해 탭 기준을 하나의 규칙으로 통일한다.
- **배지·상태 문구(새 i18n 키)**: `adjust.applied`, `adjust.undo`, `adjust.backHalf`, `adjust.forwardHalf`, `stat.tapOffset`, `form.autoWeak`("자동 추정(약함)"), `form.autoListening`("구조를 듣는 중").

## 4. Architecture, data model and telemetry (local first) / 아키텍처·데이터 모델·텔레메트리(로컬 우선)

### 4.1 Modules and connection points / 모듈과 연결 지점

| New or changed file / 새 파일·변경 파일 | Responsibility / 책임 | Connects to / 연결 지점 |
| --- | --- | --- |
| `poc/src/engine/form-features.js` (new) | Pure frame and beat features from mel frames: band energy, flux, chroma, beat/bar aggregation / 멜 프레임에서 대역 에너지·플럭스·크로마와 박·마디 요약을 만드는 순수 함수 | `spectrogram.js` frames (`{ index, mel }`, 50 fps); `BeatClock.timeOf` for beat times / `spectrogram.js` 프레임과 `BeatClock.timeOf` |
| `poc/src/engine/form-estimator.js` (new) | Bar feature ring (last 48 bars), phrase-length autocorrelation, 8-bar block SSM, novelty, AABA/ABAC/12-bar templates, hysteresis state machine; emits plain proposal objects / 마디 특징 링 버퍼(48마디), 프레이즈 길이 자기상관, 8마디 블록 SSM, 새로움, AABA·ABAC·12마디 템플릿, 히스테리시스 상태 기계 | `FORMS` and `locate` in `form.js`; results consumed by `main.js` near `#form` / `form.js`의 `FORMS`·`locate`, `main.js`의 `#form` 주변 |
| `poc/src/engine/phase-compensator.js` (new) | `compensateTap`, `clampOffset`, `learnOffset`, offset storage helpers; pure math, Node-testable / `compensateTap`·`clampOffset`·`learnOffset`·저장 도우미. 순수 계산이라 Node에서 시험 | `BeatClock.indexAt`, `timeOf`, `period`; `microphone.time`; `looksBluetooth` in `microphone.js` / `BeatClock` 격자, `microphone.time`, `looksBluetooth` |
| `poc/src/engine/clock.js` | Add `anchorBeat(index, formSet)` (anchor an exact beat index without re-rounding), `snapshot()` / `restore(state)`, and `drainEvents` events `barcount.form.*` if emitted from the clock; existing `markOne`, `shiftBeat`, `shiftHalf`, `shiftBars` unchanged / `anchorBeat(index, formSet)`(다시 반올림 없이 정확한 박 번호에 기준), `snapshot()`·`restore(state)` 추가, 기존 조작은 그대로 | `markOne` callers in `main.js` (`markOne`, `markForm`, `chooseSection`) |
| `poc/src/engine/tracker.js`, `worker.js` | Optional: create `FormFeatureCollector` in the worker, feed it each new mel frame as `RollingSpectrogram.push` produces them, and include a compact per-bar summary in the analysis message (or emit `form-features` messages once per bar) / 선택: 워커에 `FormFeatureCollector`를 두고 새 멜 프레임마다 넣어, 분석 메시지에 마디 요약을 싣거나 마디마다 `form-features` 메시지로 보냄 | `Tracker.push`, `RollingSpectrogram.push`; must not delay `Tracker.analyze` / `Tracker.analyze`를 늦추지 않아야 함 |
| `poc/src/ui/main.js` | `markForm()` → compensated anchor (`tapCompensatedFormStart(event)` using `event.timeStamp`), same for `markOne` and `chooseSection`; badge, Undo toast, ±0.5 beat buttons, optional proposal chip beside `#form` / `markForm()`을 보정 기준으로, `markOne`·`chooseSection`도 동일. 배지, Undo 토스트, ±0.5박 버튼, `#form` 옆 제안 칩 | `bindTimedButton` (`pointerdown`), `correct()`, `renderCount`, `renderMap`, `renderCue`, `recordCorrection` |
| `poc/src/telemetry/logger.js`, `labels.js` | Add `barcount.form.proposal`, `barcount.form.auto_switch`, `barcount.form.rollback` to `EVENTS`; extend `barcount.correction.form_start` payload with `appliedOffsetMs`, `latencyOffsetMs`, `nBack`, `snapBeats`, `microAdjust`; keep enum-only values / 이벤트 추가, `form_start` 보정 라벨에 보정 수치 추가, enum 값만 유지 | `TelemetryLog.record`, `sanitizePayload`, `correctionDelta` |
| `poc/src/ui/i18n/ko.js`, `en.js`, `poc/test/units.mjs` | New copy keys in both languages; unit tests (see P1–P3) / 새 문구 키와 단위 시험 | Existing i18n parity test and `node poc/test/units.mjs` CI workflow |

One design constraint: the model needs its 0.5/0.25 s cadence undisturbed. Form features are computed from mel frames that are already produced, and the estimator runs at bar boundaries (every 4 beats; 1.7–2.2 s at 110–140 BPM), so it fits between inference slots in the worker or on the main thread after the `analysis` message.

설계 제약 하나: 모델의 0.5/0.25초 간격을 방해하면 안 됩니다. 구조 특징은 이미 만들어지는 멜 프레임에서 계산하고 추정기는 마디 경계(4박마다, 110~140 BPM에서 1.7~2.2초)에서만 돌므로, 워커의 추론 사이 빈틈이나 `analysis` 메시지 뒤 메인 스레드에서 처리할 수 있습니다.

### 4.2 Data model (derived numbers only) / 데이터 모델(파생 수치만)

- **Bar feature vector** (one per bar, last 48 kept): `barIndex`, `low`, `mid`, `high` (mean log band energy), `flux` (mean onset strength), `accent[4]` (onset energy on beats 1–4), `chroma[12]` (mean), `lowRatio` (vs trailing median), `barTime` (predicted beat 1 time).
- **Proposal object** (plain, no DOM, no audio): `{ atBar, boundaryTime, phraseBars, pattern: "aaba" | "abac" | "blues12" | "phrase8" | "phrase12", section, status: "collecting" | "weak" | "proposal" | "confirmed", confidence }`.
- **Compensation result**: `{ beatIndex, tStart, appliedOffsetMs, latencyOffsetMs, nBack, snapBeats, source: "tap" | "learned" | "bluetooth" }`.
- **Persistent local state**: `hp:barcount:tapOffset:v1` (`{ offsetMs, bluetoothOffsetMs, samples, updatedAt }`, numbers only) and the existing opt-in `hp:telemetry:barcount:*` keys. Nothing leaves the device.

- **마디 특징 벡터**(마디당 하나, 최근 48개 유지): `barIndex`, `low`, `mid`, `high`(평균 로그 대역 에너지), `flux`(평균 온셋 강도), `accent[4]`(1~4박 온셋 에너지), `chroma[12]`(평균), `lowRatio`(직전 중앙값 대비), `barTime`(예측 1박 시각).
- **제안 객체**(순수 데이터, DOM·소리 없음): `{ atBar, boundaryTime, phraseBars, pattern, section, status, confidence }`.
- **보정 결과**: `{ beatIndex, tStart, appliedOffsetMs, latencyOffsetMs, nBack, snapBeats, source }`.
- **로컬 저장**: `hp:barcount:tapOffset:v1`(숫자만)과 기존 옵트인 `hp:telemetry:barcount:*`. 어디로도 보내지 않는다.

### 4.3 Telemetry and validation metrics (local first) / 텔레메트리와 검증 지표(로컬 우선)

Telemetry stays opt-in, local-only and shaped by the existing logger rules: Schema v1 envelope (`schemaVersion`, `app: "barcount"`, `ts`, `event`, `payload`), ring buffer 2,000 events, payload values numbers/booleans/null/short enum strings only, blocked keys and free text dropped, no audio, no spectrogram frames, no device names. New events and fields:

| Event / 이벤트 | When / 시점 | Payload / 값 |
| --- | --- | --- |
| `barcount.correction.form_start` (extended) / 확장 | Every `새 프레이즈 시작`, `첫 박`, section anchor / 탭 기준마다 | Existing `kind`, `deltaBeats`, `deltaMs`, `estimatedBpm`, … plus `appliedOffsetMs`, `latencyOffsetMs`, `nBack`, `snapBeats`, `microAdjust`, `bluetooth` / 기존 값에 보정 수치를 더함 |
| `barcount.form.proposal` / 제안 | Proposal gate passed (status proposal / weak) / 제안 기준 통과 | `pattern`, `section`, `confidence`, `atBar`, `phraseBars`, `status` |
| `barcount.form.auto_switch` / 자동 전환 | Auto switch applied at a beat 1 / 1박에서 자동 전환 적용 | `pattern`, `section`, `confidence`, `atBar`, `fromPattern` |
| `barcount.form.rollback` / 되돌림 | User overrides or undoes an auto switch / 사용자가 자동 전환을 덮어쓰거나 되돌림 | `atBar`, `barsSinceSwitch`, `reason: "manual" \| "undo"` |

Validation metrics read from the downloaded JSON (derived offline, never uploaded):

| Metric / 지표 | Definition / 정의 | Target / 목표 |
| --- | --- | --- |
| Tap offset distribution / 탭 보정값 분포 | Histogram of `appliedOffsetMs` and `latencyOffsetMs` by BPM bucket (median, IQR) / BPM 구간별 히스토그램 | After learning, abs(appliedOffsetMs − expected) ≤ 100 ms; no systematic bias by BPM / 학습 후 기대값과 100 ms 이내, BPM별 편향 없음 |
| Tap re-correction rate / 탭 후 재수정률 | Share of `form_start` anchors followed by any beat/form correction within 4 bars / 4마디 안에 다른 보정이 오는 비율 | < 10 % in P1 simulated taps; < 20 % in field / P1 모의 탭 10% 미만, 실사용 20% 미만 |
| AABA bridge switch accuracy / AABA 브릿지 전환 정확도 | Detected B entry time vs manual annotation, per chorus / B 진입 시각과 수동 주석 비교 | Within ±1 bar for ≥ 75 % of choruses (P3) / P3에서 코러스의 75% 이상 ±1마디 |
| False-switch rollback rate / 오탐 롤백률 | `form.rollback` with `reason` after `form.auto_switch` / `auto_switch` 뒤 `rollback` 비율 | < 5 % for auto mode; 0 below the high-confidence gate / 자동 모드 5% 미만, 높은 기준 미달이면 0 |
| Undo rate / Undo 비율 | Share of taps undone within 3 s / 3초 안에 되돌린 비율 | < 5 % (signals wrong compensation) / 5% 미만(보정 오류 신호) |

## 5. Phased roadmap and acceptance criteria / 단계별 실행 로드맵과 검증 기준

| Phase / 단계 | Scope / 범위 | Deliverables / 산출물 | Acceptance and tests / 완료 기준과 시험 |
| --- | --- | --- | --- |
| **P1** | `새 프레이즈 시작` + fixed-offset / BPM back-calculation snap + `−1/+1` (and ±0.5) beat micro-adjust + 3 s Undo + debounce / 보정 버튼, 고정 지연·BPM 역산 스냅, 미세조정, Undo | `phase-compensator.js`; `clock.anchorBeat/snapshot/restore`; `main.js` wiring of `#formStart`, `#one`, `chooseSection`; i18n keys; `form_start` telemetry fields; unit tests in `poc/test/units.mjs` | Node tests simulate taps at 110 / 140 / 180 BPM with reaction 150 / 250 / 350 ms and phases across the beat: after compensation the anchored beat index equals the intended beat in 100 % of cases for `L = 250 ms` (device speaker) and `L = 550 ms` (Bluetooth); raw rounding fails at 180 BPM/350 ms (test asserts the old path is wrong and the new path is right); `−1박/+1박/−0.5박/+0.5박` move the anchor exactly that much; double tap < 120 ms is ignored; Undo restores all clock fields; offset clamps to 0–700 ms; no backward jump in `countAt(now)`; existing 40+ tests and CI (`node poc/test/units.mjs`) pass / 110·140·180 BPM 모의 탭(반응 150·250·350 ms, 여러 위상)에서 보정 후 기준 박이 의도한 박과 100% 일치, 기존 raw 반올림은 180 BPM/350 ms에서 틀림을 시험으로 확인, 미세조정 정확 이동, 더블탭 무시, Undo 복원, 오프셋 제한, 뒤로 점프 없음, 기존 시험·CI 통과 |
| **P2** | Real-time energy/chroma **phrase boundary proposal** (8 vs 12 bars) + confidence badge + proposal-only switch at bar lines / 실시간 에너지·크로마 기반 32박 프레이즈 경계 제안, 신뢰도 배지, 마디 선에서만 제안 | `form-features.js`, `form-estimator.js` (phrase length, novelty, hysteresis); worker feature feed; proposal chip and `form.proposal` event; tests with synthetic bar-feature sequences and the synthetic swing corpus (`poc/test/swing-synth.js`, `poc/test/worker.js`) | On the synthetic 8-bar corpus, boundary proposals within ±0 bars for ≥ 80 % of boundaries; zero moves mid-bar or off the 8-count grid; no proposal when confidence < 0.65; estimator cost < 5 ms/bar; `Tracker` cadence tests unchanged (0.5 s → 0.25 s only on fast devices); manual anchor suppresses proposals for 32 bars / 합성 8마디 음원에서 경계의 80% 이상 ±0마디, 마디·8카운트 중간 이동 0건, 0.65 미만 제안 없음, 마디당 5 ms 미만, `Tracker` 간격 시험 그대로, 수동 기준 뒤 32마디 제안 억제 |
| **P3** | **AABA / 12-bar blues section classification (A/B/C)** + evaluation on 20 real swing/jazz/blues recordings with annotated structure / AABA·12마디 블루스 구간 분류와 실제 음원 20곡 평가 | Section templates (AABA, ABAC, 12-bar blues), auto-switch option (default off), `form.auto_switch` / `form.rollback` events; local, non-committed evaluation set (annotations only; no copyrighted audio in the repository); results table in docs / 구간 템플릿, 자동 전환 옵션(기본 꺼짐), 이벤트, 저장소에 넣지 않는 로컬 평가셋(주석만, 저작권 음원 커밋 금지), 문서 결과표 | AABA pattern correct on ≥ 75 % of choruses within ±1 bar; B-entry detection precision and recall ≥ 0.70; auto switch only at beat 1 with snapshot ≤ 1 bar after the boundary; false-switch rollback < 5 %; zero switches below 0.80 / AABA 패턴 75% 이상 ±1마디, B 진입 정밀도·재현율 0.70 이상, 1박에서만 전환하고 경계 뒤 1마디 안에 확정, 오탐 롤백 5% 미만, 0.80 미만 전환 0건 |

P1 is self-contained and does not depend on the form detection work; P2 and P3 each ship behind a proposal-first default so a wrong estimate never moves the count by itself. The evaluation set of 20 songs remains local (copyright): record only aggregate metrics in the docs, following the summary's rule that synthetic results do not stand for real recordings.

P1은 구조 감지와 독립적으로 끝낼 수 있고, P2·P3는 제안 우선 기본값으로 내보내 잘못된 추정이 혼자서 카운트를 옮기지 않게 합니다. 20곡 평가셋은 저작권 때문에 로컬에만 두고, 합성 결과가 실제 음반 정확도를 뜻하지 않는다는 종합 정리의 원칙대로 문서에는 집계 지표만 남깁니다.

## 6. Open decisions / 남은 결정 사항

1. **Default `latency_offset_ms`**: 200 ms vs 250 ms. Recommendation: **250 ms** for the device speaker path (covers ~200–250 ms reaction plus the measured 30–60 ms display/pipeline share), plus 300 ms when the listening path is Bluetooth (`L = 550 ms`), overridden by the learned per-device value after 3 taps. / 기본 지연: 200 vs 250 ms. **250 ms** 권장(반응 200~250 ms와 실측 30~60 ms 화면·파이프라인 포함), Bluetooth면 300 ms 추가, 3번 탭 뒤 학습값이 덮어씀.
2. **Auto-switch default**: proposal only vs switch when confident. Recommendation: **proposal only** (`자동 추정(약함)` / chip with tap to accept) through P2 and P3, with automatic switching enabled only after the P3 evaluation shows false-switch rollback < 5 % on real songs. / 자동 전환 기본값: 제안만 vs 확신 시 자동. P3 실제 곡 평가에서 오탐 롤백 5% 미만이 확인될 때까지 **제안만** 권장.
3. **Supported form priority**: `AABA` → `12-bar Blues` → `ABAC`. Recommendation: the same order — AABA already has `FORMS.aaba` and the A1/A2/B/A3 map, `blues12` exists and is the second swing-dance repertoire, and ABAC needs extra templates and a brighter B/C split. / 지원 송폼 우선순위: `AABA` → `12-bar Blues` → `ABAC`. 같은 순서 권장 — AABA는 이미 `FORMS.aaba`와 구간 지도가 있고, `blues12`는 두 번째 레퍼토리이며, ABAC는 템플릿과 B/C 구분이 더 필요함.
4. **Copy**: rename `action.formStart` to `새 프레이즈 시작` / "New phrase start" (chorus: `새 코러스 시작` / "New chorus start") while keeping `#formStart`. Recommendation: yes. / 문구: `새 프레이즈 시작`으로 바꾸고 `#formStart` 유지. 권장: 예.
5. **Micro-adjust scope**: adjust only the current anchor, or also nudge the stored offset. Recommendation: adjust the current anchor immediately and update the learned offset with half weight so the next tap is closer. / 미세조정 범위: 현재 기준만 옮길지, 저장 오프셋도 고칠지. 현재 기준을 바로 옮기고 학습 오프셋을 절반 무게로 고쳐 다음 탭이 가까워지게 권장.

---

> This document is kept as written (2026-12-31). Its structure-detection part (§2 and P2/P3 in §5) is extended and superseded by [정밀 음악구조 자동 감지 전략 v2](music-structure-auto-detection-strategy-v2-2027-01-02.md) (2027-01-02), where the default form choice also becomes automatic detection. / 이 문서는 2026-12-31 내용을 보존한다. 구조 감지 부분(§2, §5의 P2/P3)은 [정밀 음악구조 자동 감지 전략 v2](music-structure-auto-detection-strategy-v2-2027-01-02.md)에서 더 정밀한 이론·문헌·오픈소스 근거로 확장·대체되었고, 기본 구조 선택값도 자동 감지로 바뀌었다.
