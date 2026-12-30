# Adaptive fast tracing and the opt-in tuning log / 적응형 빠른 추적과 옵트인 조정 기록

As of December 30, 2026. This note explains the two additions in one place: why the count reacts faster after it settles, and what the optional local tuning log stores.

2026년 12월 30일 기준. 이 문서는 두 가지 추가 사항을 한곳에 정리합니다. 안정화 뒤 카운트가 더 빨리 반응하는 이유와, 선택형 로컬 조정 기록이 무엇을 담는지입니다.

## 1. Adaptive fast tracing / 적응형 빠른 추적

The listening window (`windowSeconds: 10`) and the minimum audio length (`minSeconds: 4`) stay as they are, because they decide how well Beat This! reads the music. Only the interval between model runs and the number of agreeing estimates the clock asks for change, and only after the run has settled.

듣는 길이(`windowSeconds: 10`)와 최소 소리 길이(`minSeconds: 4`)는 Beat This!가 음악을 읽는 정확도를 좌우하므로 그대로 둡니다. 모델 실행 간격과 박 시계가 합의를 기다리는 횟수만, 그것도 안정화된 뒤에만 줄입니다.

### Inference cadence (`poc/src/engine/tracker.js`) / 추론 간격

| Rule | Value | Basis |
| --- | --- | --- |
| Regular interval | 0.5 s | Current setting |
| Fast interval | 0.25 s | Twice as often, still 10 s of audio per estimate |
| Steady runs | 8 normal estimates in a row (confidence ≥ 0.55) | About 4 s of usable audio; a null or low-confidence estimate resets the count |
| Fast model limit | median of the last 5 runs ≤ 200 ms | 80 % of the 250 ms slot; leaves 50 ms for audio intake, messages and heat. Measured GPU ≈ 170 ms (passes), CPU ≈ 470 ms (stays at 0.5 s) |

| 규칙 | 값 | 근거 |
| --- | --- | --- |
| 기본 간격 | 0.5초 | 지금 설정 |
| 빠른 간격 | 0.25초 | 두 배 자주 돌지만 추정마다 보는 소리는 여전히 10초 |
| 안정화 횟수 | 연속 8번 정상 추정(신뢰도 0.55 이상) | 쓸 수 있는 소리 약 4초. 빈 추정이나 낮은 신뢰도가 나오면 횟수가 0으로 돌아간다 |
| 빠른 모델 한도 | 최근 5번 실행의 중앙값 ≤ 200 ms | 250 ms 간격의 80 %. 나머지 50 ms는 소리 입력·메시지 처리·발열 여유. 실측 GPU 약 170 ms(통과), CPU 약 470 ms(0.5초 유지) |

- One slow run does not flip the cadence: with the median of 5, three slow runs are needed to return to 0.5 s. Silence and `reset()` also return to the regular interval.
- 느린 실행 한 번으로는 간격이 바뀌지 않습니다. 5번의 중앙값이라 느린 실행이 3번 있어야 0.5초로 돌아갑니다. 조용해지거나 `reset()` 때도 기본 간격으로 돌아갑니다.

### Agreement gates (`poc/src/engine/clock.js`) / 합의 기준

| Rule | Before | After settling | Guard |
| --- | --- | --- | --- |
| Jump to a shifted beat | 4 votes | 2 votes | Only when every vote in the run has confidence ≥ 0.72 |
| Change double/half tempo | 12 votes | 6 votes | Only with confidence ≥ 0.72; low confidence still needs 12 |
| Start the count | 2 votes | 2 votes (unchanged) | — |

| 규칙 | 이전 | 안정화 후 | 가드 |
| --- | --- | --- | --- |
| 밀린 박으로 옮기기 | 4표 | 2표 | 이어진 표가 모두 신뢰도 0.72 이상일 때만 |
| 두 배/절반 템포로 바꾸기 | 12표 | 6표 | 신뢰도 0.72 이상일 때만. 낮으면 12표 필요 |
| 카운트 시작 | 2표 | 2표 (그대로) | — |

- **Settled**: 6 matching estimates in a row. The latch clears on start, jump, octave change and reset; a pending disagreement does not clear it, so a real change can be confirmed with the short gate.
- **안정화**: 일치하는 추정이 6번 이어지는 것. 시작·점프·옥타브 변경·초기화 때 풀립니다. 아직 확인 중인 불일치는 풀지 않으므로, 진짜 변경은 짧은 기준으로 확인할 수 있습니다.
- **User locks**: `barLocked` keeps the beat position across a jump exactly as before, and `tempoLocked` blocks automatic octave changes. The shorter gates never override them.
- **사용자 잠금**: `barLocked`는 점프 뒤에도 박 위치를 그대로 이어 가고, `tempoLocked`는 자동 옥타브 변경을 막습니다. 짧은 기준이 이 보호를 넘지 않습니다.
- **Beat 1 evidence**: it fades by 0.85 per 0.5 s of music, not per estimate, so the fast interval keeps the same memory as the regular one.
- **첫 박 근거**: 추정 횟수가 아니라 음악 0.5초마다 0.85배로 줄어듭니다. 그래서 빠른 간격에서도 기본 간격과 같은 길이를 기억합니다.
- **Turn off / roll back**: pass `{ adaptive: false }` to `Tracker` or `BeatClock` to get the old behaviour, or revert this change.
- **끄기·되돌리기**: `Tracker`나 `BeatClock`에 `{ adaptive: false }`를 넘기면 이전 동작으로 돌아갑니다. 아니면 이 변경을 되돌립니다.

### Resulting delay / 체감 지연

| Situation | Before | After (fast cadence, high confidence) |
| --- | --- | --- |
| Next estimate after the audio | up to 0.50 s | up to 0.25 s |
| Shifted beat accepted (jump) | 4 × 0.5 = 2.0 s | 2 × 0.25 = 0.5 s |
| Double/half tempo accepted | 12 × 0.5 = 6.0 s | 6 × 0.25 = 1.5 s |
| Slow device (model run > 200 ms) | 0.5 s, 4 votes, 12 votes | unchanged |

| 상황 | 이전 | 이후(빠른 간격, 높은 신뢰도) |
| --- | --- | --- |
| 소리 뒤 다음 추정까지 | 최대 0.50초 | 최대 0.25초 |
| 밀린 박 받아들이기(점프) | 4 × 0.5 = 2.0초 | 2 × 0.25 = 0.5초 |
| 두 배/절반 템포 받아들이기 | 12 × 0.5 = 6.0초 | 6 × 0.25 = 1.5초 |
| 느린 기기(모델 실행 > 200 ms) | 0.5초, 4표, 12표 | 그대로 |

## 2. Opt-in tuning log / 옵트인 조정 기록

Off by default. In Settings the user ticks "Save a tuning log on this device (off by default)" to record; the same place has one-tap "Download log (JSON)" and "Clear log". Nothing is sent anywhere (stage 1, local `localStorage` ring buffer, at most 2,000 events).

기본은 꺼짐입니다. 설정에서 "조정 기록을 이 기기에 저장 (기본 꺼짐)"을 켜면 기록하고, 같은 곳의 "기록 JSON 내려받기"와 "기록 지우기" 버튼으로 한 번에 내려받거나 지웁니다. 어디로도 보내지 않습니다(1단계, 브라우저 `localStorage` 링 버퍼, 최대 2,000건).

### What is stored / 저장하는 것

Every event uses the HobbiesPark telemetry envelope Schema v1 (`hobbiesParkPlatform` strategy 5.5.3), ready for `POST https://hobbiespark.onrender.com/api/v1/telemetry` later. Payload values are numbers, booleans, null or short enum strings only.

모든 이벤트는 HobbiesPark 텔레메트리 봉투 Schema v1(플랫폼 전략 5.5.3)을 따르므로 나중에 `POST https://hobbiespark.onrender.com/api/v1/telemetry`로 그대로 보낼 수 있습니다. payload 값은 숫자, 불리언, null, 짧은 enum 문자열만 씁니다.

| Event | When | Main payload fields |
| --- | --- | --- |
| `barcount.inference.summary` | At most once per second while listening | `bpm`, `period`, `confidence`, `barClarity`, `octaveRatio`, `rmsSummary`, `silent`, `errorSec`, `modelMs`, `intervalSeconds`, `engine`, `form` |
| `barcount.clock.start` / `jump` / `octave_change` / `reset` | When the clock starts, jumps, changes octave or stops a run | `bpm`, `period`, `confidence`, `factor` or `reason`, `barLocked` |
| `barcount.correction.one` / `swap` / `tempo_half` / `tempo_double` / `half_shift` / `form_start` | When the user corrects the count | `kind`, `estimatedBpm`, `correctedBpm`, `deltaBpm`, `estimatedBeat`, `correctedBeat`, `estimatedBar`, `correctedBar`, `deltaBeats`, `deltaMs`, `confidence`, `intervalSeconds`, `modelMs`, `form` |

- **Correction deltas**: `deltaBeats` is how far the count moved within a bar, from -2 to 1 (half shift: ±0.5), and `deltaMs` is the same distance in milliseconds. Bar numbers restart when the user marks beat 1, so they are not part of the delta. Tempo corrections carry `deltaBpm` only. A press that changes nothing is not logged.
- **보정 차이**: `deltaBeats`는 한 마디 안에서 카운트가 움직인 거리로 -2~1(반 박 이동은 ±0.5)이고, `deltaMs`는 같은 거리를 밀리초로 적은 값입니다. 첫 박을 누르면 마디 번호가 새로 시작하므로 차이에 넣지 않습니다. 템포 보정은 `deltaBpm`만 남깁니다. 바뀐 것이 없는 누름은 기록하지 않습니다.
- **Never stored**: audio samples, spectrogram/mel frames, waveform buffers, file paths, microphone or device names, free text. The logger's sanitizer drops such keys and any non-enum string before saving.
- **절대 저장하지 않음**: 오디오 표본, 스펙트로그램·멜 프레임, 파형 버퍼, 파일 경로, 마이크·장치 이름, 자유 문자열. 기록기의 정리 함수가 저장 전에 그런 키와 enum 형태가 아닌 문자열을 버립니다.
- These numbers are derived summaries that cannot be turned back into the music (copyright), do not identify the user (privacy), and keep each event a few hundred bytes (size).
- 이 수치들은 음악으로 되돌릴 수 없는 파생 요약이라(저작권) 사용자를 식별하지 못하고(프라이버시) 건당 몇백 바이트로 작습니다(용량).
