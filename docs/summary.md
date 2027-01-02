# barCount project summary / barCount 종합 정리

As of December 30, 2026. This document brings together the requirements, the research and decisions, what has been built so far, and the remaining work.

2026년 12월 30일 기준. 요구사항, 조사와 판단, 지금까지 구현한 것, 남은 일을 한곳에 모은 문서입니다.

## 1. Conclusion / 결론

- **Current state**: The POC web page runs in a browser on the development PC. It counts the bars of music heard through the microphone and shows how many bars are left before the chorus or phrase changes.

  **지금 상태**: POC 웹 페이지가 개발 PC의 브라우저에서 동작합니다. 마이크로 들은 음악의 마디를 세고, 코러스와 프레이즈가 바뀌기 전에 남은 마디를 알려 줍니다.

- **Confirmed**: On synthetic swing audio with known answers, it found the correct tempo and beats in all 7 songs that have drums. After one correction with the buttons, the count held to the end of the test in all 8 songs.

  **확인한 것**: 정답을 아는 합성 스윙 음원에서 드럼이 있는 7곡의 템포와 박을 모두 맞혔습니다. 버튼으로 한 번 맞춘 뒤에는 8곡 모두 시험이 끝날 때까지 카운트가 유지됐습니다.

- **Not confirmed**: It has not been tested with real recordings, a real microphone, an Android phone, or earbuds connected.

  **확인하지 못한 것**: 실제 음반, 실제 마이크, Android 폰, 이어폰 연결 상태에서는 아직 시험하지 않았습니다.

- **Biggest problem**: It is not good at finding beat 1 on its own. Only 2 of the 7 songs stayed correct to the end.

  **가장 큰 문제**: 첫 박을 스스로 찾는 정확도가 낮습니다. 7곡 중 끝까지 맞은 곡은 2곡입니다.

- **Decision**: The default is not full automation. The user taps beat 1 once, and the app keeps counting from there. The next step is to measure it on real songs.

  **판단**: 완전 자동에 기대지 않고, 사용자가 첫 박을 한 번 눌러 맞추고 앱이 이어서 세는 방식을 기본으로 둡니다. 다음 할 일은 실제 곡으로 재는 것입니다.

## 2. What we are building / 무엇을 만드는가

A tool that listens to music and counts 1 to 8 across two bars. It shows the bar number separately and highlights each bar's first beat. It is mainly for swing jazz, Lindy Hop, Balboa, blues and boogie-woogie. Knowing **when the chorus or phrase changes** is a core feature for dancers.

음악을 듣고 두 마디를 1~8로 셉니다. 마디 번호는 따로 표시하고, 각 마디의 첫 박인 1과 5에서 별표를 표시합니다. 주로 스윙 재즈, 린디합, 발보아, 블루스, 부기우기에 씁니다. **코러스와 프레이즈가 언제 바뀌는지** 미리 알리는 것이 핵심 기능입니다.

| Requirement | Description | Stage | Status |
| --- | --- | --- | --- |
| Bar count | Count bar numbers and beats together | POC | Done |
| Change notice | Announce chorus and phrase changes in advance | On screen in the POC, by voice in the MVP | On screen only |
| Sound check | Check the level and quality of the incoming sound | Level in the POC, everything in the MVP | Level only |
| Input selection | Device microphone, earbud microphone, or a comparison of both | Selection in the MVP, automatic comparison in PRODUCT | Microphone selection done early |
| Earbud voice | Count on screen and by voice when earbuds are connected | MVP | Not started |
| Title search | Find the title and artist of the music being played | MVP | Not started |
| Meter to match the song | Switch to 3/4, 6/8 and so on, based on song information | MVP | Not started |
| Multiple platforms | Web, app and desktop program for PCs, tablets and smartphones | PRODUCT | Not started |

| 요구 | 내용 | 들어가는 단계 | 상태 |
| --- | --- | --- | --- |
| 마디 카운트 | 마디 번호와 박을 함께 셈 | POC | 구현 |
| 전환 예고 | 코러스, 프레이즈가 바뀌기 전에 알림 | POC는 화면, MVP는 음성 | 화면만 구현 |
| 사운드 체크 | 들어오는 소리의 레벨과 음질 확인 | POC는 레벨, MVP에서 전체 | 레벨만 구현 |
| 입력 고르기 | 본체 마이크, 이어폰 마이크, 둘을 비교 | 고르기는 MVP, 자동 비교는 PRODUCT | 마이크 고르기만 먼저 구현 |
| 이어폰 음성 | 이어폰이 연결되면 화면과 음성으로 알림 | MVP | 시작 전 |
| 제목 검색 | 들은 음악의 제목과 아티스트 찾기 | MVP | 시작 전 |
| 곡에 맞춘 박자 | 곡 정보에 맞춰 3/4, 6/8 등으로 전환 | MVP | 시작 전 |
| 여러 플랫폼 | 웹, 앱, 실행 프로그램으로 PC, 태블릿, 스마트폰 지원 | PRODUCT | 시작 전 |

## 3. Decisions from the research / 조사에서 나온 판단

### Platform: start on the web, then wrap the same code / 플랫폼: 웹으로 시작하고 같은 코드를 감싼다

The web opens directly on every device, so it is the smallest way to start. Listening with the screen off and store distribution are hard on the web, so in PRODUCT the same code is wrapped with Capacitor for phones and tablets and with Electron for PCs. Tauri is not used because its microphone support on Linux is uncertain.

웹은 모든 기기에서 바로 열려 가장 작게 시작할 수 있습니다. 화면을 끈 채 듣기나 스토어 배포는 웹으로 어려우므로 PRODUCT에서 폰과 태블릿은 Capacitor, PC는 Electron으로 감쌉니다. Tauri는 Linux에서 마이크 지원이 불확실해 쓰지 않습니다.

### Earbuds: listen with the device microphone, announce through the earbuds / 이어폰: 본체 마이크로 듣고 이어폰으로 알린다

- The QCY C50i microphone can pick up music. However, opening an earbud microphone switches the earbuds to the call connection, which lowers both recording and playback quality. The default input is therefore the device microphone.

  QCY C50i의 마이크로도 수음할 수 있습니다. 하지만 이어폰 마이크를 열면 통화용 연결로 바뀌어 수음과 재생 음질이 함께 떨어집니다. 그래서 기본 입력은 본체 마이크입니다.

- Earbud sound arrives about 0.3 seconds late ([SoundGuys measurements](https://soundguys.com/android-bluetooth-latency-22732)). That is as long as one beat at 200 BPM, so the voice must predict the next beat and play early.

  이어폰 소리는 약 0.3초 늦게 들립니다([SoundGuys 측정](https://soundguys.com/android-bluetooth-latency-22732)). 200 BPM의 한 박과 같은 길이라, 음성은 다음 박을 예측해 미리 재생해야 합니다.

- The C50i is the first test device. There is no device-specific code, and every connected device is handled the same way.

  C50i는 첫 시험 기기입니다. 전용 코드는 두지 않고 연결된 모든 장치를 같은 방식으로 다룹니다.

### Model: run Beat This! small repeatedly on short sections / 모델: Beat This! small을 짧은 구간에 반복해서 돌린다

- Its code and weights are under the MIT license, it scores well in public tests, and the file is small.

  코드와 가중치가 MIT 라이선스이고, 공개 시험에서 정확도가 높으며, 파일이 작습니다.

- Beat-1 scores (downbeat F1) for the real-time model in the same family vary widely by genre: 89.0 for pop, 63.4 for jazz and 59.5 for blues ([Beat This! Live paper](https://arxiv.org/pdf/2611.34277)).

  같은 계열의 실시간 모델은 첫 박 점수(다운비트 F1)가 팝 89.0, 재즈 63.4, 블루스 59.5로 장르 차이가 큽니다([Beat This! Live 논문](https://arxiv.org/pdf/2611.34277)).

- The original Beat This! scored 86.5 on 267 jazz recordings ([JSIR paper](https://arxiv.org/html/2610.15356)). The test songs differ, so this cannot be compared directly with the values above.

  원본 Beat This!는 재즈 음원 267곡에서 86.5였습니다([JSIR 논문](https://arxiv.org/html/2610.15356)). 시험 곡이 달라 위 값과 직접 비교할 수는 없습니다.

- Both papers analyzed audio files. Results through a microphone may be lower.

  두 논문의 값은 모두 음원 파일을 분석한 것입니다. 마이크로 들으면 더 낮을 수 있습니다.

### Swing dance music: tempo and form matter more than meter changes / 스윙 댄스 음악: 박자 전환보다 템포와 구조가 중요하다

| Dance | Tempo | Default form |
| --- | --- | --- |
| Lindy Hop | [110–190 BPM](https://swing.princeton.edu/music), more broadly [120–260 BPM](https://lurklurk.org/lindyhop/musical_structure.html) | 8 bars or [32-bar AABA](https://en.wikipedia.org/wiki/Thirty-two-bar_form) |
| Balboa | [140–270 BPM](https://swing.princeton.edu/music) | 8 bars or 32-bar AABA |
| Blues | No source found that states a range | [12 bars](https://en.wikipedia.org/wiki/Twelve-bar_blues) |
| Boogie-woogie | Not confirmed | [Mostly 12 bars](https://en.wikipedia.org/wiki/Boogie-woogie) |

| 춤 | 템포 | 구조 초깃값 |
| --- | --- | --- |
| 린디합 | [110~190 BPM](https://swing.princeton.edu/music), 넓게는 [120~260 BPM](https://lurklurk.org/lindyhop/musical_structure.html) | 8마디 또는 [32마디 AABA](https://en.wikipedia.org/wiki/Thirty-two-bar_form) |
| 발보아 | [140~270 BPM](https://swing.princeton.edu/music) | 8마디 또는 32마디 AABA |
| 블루스 | 범위를 밝힌 자료를 찾지 못함 | [12마디](https://en.wikipedia.org/wiki/Twelve-bar_blues) |
| 부기우기 | 확인하지 못함 | [대부분 12마디](https://en.wikipedia.org/wiki/Boogie-woogie) |

### Title search: a commercial service is needed / 제목 검색: 상용 서비스가 필요하다

Free open-source tools find only songs you have registered yourself. [AudD](https://docs.audd.io/) is the first choice because it works the same way on PCs and phones. None of the recognition services we looked at returns a time signature, so the meter is decided from saved values, the model's estimate and the genre. Nearby conversation can be captured too, so audio is sent only when the user presses the button.

무료 오픈소스는 직접 등록한 곡만 찾습니다. PC와 폰에서 같은 방식으로 쓸 수 있는 [AudD](https://docs.audd.io/)가 1순위입니다. 조사한 인식 서비스 중 박자표를 주는 곳은 없었으므로, 박자는 저장값과 모델 추정, 장르를 합쳐 정합니다. 주변 대화가 섞일 수 있어 사용자가 누를 때만 보냅니다.

## 4. What has been built / 구현한 것

### POC web page (`poc/`) / POC 웹 페이지 (`poc/`)

All audio analysis happens on the device. Nothing is saved or sent.

소리 분석은 모두 기기 안에서 하고, 저장하거나 보내지 않습니다.

```
microphone → mel spectrogram → model (every 0.5 s) → beat estimate → beat clock → song form → screen
src/io       spectrogram.js    model.js              estimate.js     clock.js     form.js     src/ui
```

```
마이크 → 멜 스펙트로그램 → 모델(0.5초마다) → 박 추정 → 박 시계 → 곡의 구조 → 화면
src/io    spectrogram.js     model.js           estimate.js  clock.js    form.js      src/ui
```

- **Beat estimate**: picks the tempo and beat positions that best fit the model output.

  **박 추정**: 모델 출력에서 가장 잘 맞는 템포와 박 위치를 고릅니다.

- **Beat clock**: runs on its own while the estimates nudge it. One or two bad estimates do not disturb the count.

  **박 시계**: 추정값으로 조금씩 고치면서 스스로 돕니다. 추정이 한두 번 튀어도 카운트가 흔들리지 않습니다.

- **Manual controls**: "This is 1", ±1 beat, 1↔3, half a beat, and double or half tempo. What the user sets takes priority over the automatic estimate.

  **수동 조작**: "지금이 1", ±1박, 1↔3, 반 박, 템포 두 배와 절반. 사용자가 정한 값이 자동 추정보다 우선합니다.

- **Change notice**: 4-, 8- and 16-bar phrases, 12-bar blues and 32-bar AABA. It shows the bars left and highlights the notice from 2 bars before the change.

  **전환 예고**: 4, 8, 16마디 프레이즈, 12마디 블루스, 32마디 AABA를 고를 수 있습니다. 남은 마디를 보여 주고 2마디 전부터 강조합니다.

  **반복 구조 후보**: 자동 찾기는 AABA·12마디 블루스와 함께 `ABC`, `ABAC`처럼 들리는 구간 조합도 제안합니다. 일반 후보는 12~48마디를 4마디 단위로 비교해 두 주기가 뚜렷할 때 표시합니다. 같은 구간이 이어지면 하나로 묶어 8·4·8·12마디처럼 서로 다른 길이도 표시할 수 있습니다. 시작 위치와 구간 이름은 추정 결과이며, 자동 구간 전환이 켜져 있으면(기본) 근거 0.80 이상 후보가 구간 경계에서 자동 적용되고, 끄면 수락 버튼을 누른 뒤 화면에 적용됩니다.

- **Screen**: one large number, a map of the song form and the next change, in Korean and English. The benchmark and design choices are in [UI benchmark and what the POC page adopted](ui-ux-implementation.md).

  **화면**: 큰 숫자 하나와 곡의 구조 지도, 다음 전환을 한국어와 영어로 보여 줍니다. 벤치마크와 설계 판단은 [UI 벤치마크와 POC 화면에 반영한 것](ui-ux-implementation.md)에 있습니다.

- **When the song changes**: if the tempo changes or the music stops, the beat 1 and chorus position set for the previous song are dropped.

  **곡이 바뀔 때**: 템포가 달라지거나 조용해지면 앞 곡에 맞춘 첫 박과 코러스 위치를 버립니다.

- **Auto find progress and Studio/Live mode**: the auto find line shows the bars collected toward the next milestone (16 for the minimum history, 32 for one AABA chorus), the bars left in a manual hold, or the closest below-threshold candidate marked "unconfirmed". Studio (default) keeps the original thresholds. Live raises the harmonic share of bar similarity to 0.95 and lowers energy/timbre to 0.05, relaxes the repeat, AABA and blues gates, holds the last stable suggestion for up to 8 bars through a shaky downbeat or tempo change, and shortens the manual correction hold to 16 bars. With **Settings > Automatic form switch** on (default), a candidate with confidence 0.80 or higher applies by itself at a section boundary; with it off, the candidate waits for the accept button. Picking a form in the menu at any time restores and fixes it at once and stops auto finding.

  **자동 찾기 진행률과 음원/라이브 모드**: 자동 찾기 줄에 다음 기준까지 모은 마디(최소 이력 16, AABA 한 코러스 32), 수동 보류의 남은 마디, 문턱에 못 미친 가장 가까운 후보를 "후보 미확정"으로 보여 줍니다. 음원(기본)은 기존 문턱을 유지합니다. 라이브는 마디 유사도의 화성 비중을 0.95로 높이고 에너지·음색 비중을 0.05로 낮추며 반복·AABA·블루스 문턱을 완화하고, 첫 박이 흔들리거나 템포가 바뀌는 동안 직전 안정 제안을 최대 8마디 유지하며, 수동 보정 보류를 16마디로 줄입니다. **설정 > 자동 구간 전환**이 켜져 있으면(기본) 근거 0.80 이상 후보가 구간 경계에서 자동 적용되고, 끄면 수락 버튼을 누를 때까지 기다립니다. 구조 메뉴에서 원하는 구조를 직접 고르면 즉시 그 구조로 복구·고정되고 자동 찾기는 멈춥니다.

- **Default form choice**: a fresh visit starts on **Auto find** (automatic detection). Automatic switching is on by default (BC-03 decision, 2027-01-02); a candidate below 0.80 never switches and switching happens only at a section boundary. A form the user picks stays chosen for the visit. The theory, literature, open-source comparison and the two-tier real-time plan are in [precision music-structure auto-detection strategy v2](music-structure-auto-detection-strategy-v2-2027-01-02.md).

  **기본 구조 선택**: 새로 열면 **자동 찾기**(자동 감지)로 시작합니다. 자동 구간 전환은 기본 켜짐(BC-03 결정, 2027-01-02)으로, 0.80 미만 후보는 전환하지 않고 구간 경계에서만 전환합니다. 사용자가 직접 고른 구조는 방문 동안 유지됩니다. 이론·문헌·오픈소스 비교와 2단 실시간 설계는 [정밀 음악구조 자동 감지 전략 v2](music-structure-auto-detection-strategy-v2-2027-01-02.md)에 있습니다.

- **Hardware**: uses the GPU (WebGPU) first. If that is not available, it runs on the CPU and shortens the listening window from 10 seconds to 6.

  **실행 장치**: GPU(WebGPU)를 먼저 쓰고, 안 되면 CPU에서 듣는 길이를 10초에서 6초로 줄여 돌립니다.

The engine never calls the browser UI or microphone code directly. This way, only the input layer has to change when it becomes an app or a desktop program.

엔진은 브라우저 화면이나 마이크 코드를 직접 부르지 않습니다. 앱과 실행 프로그램으로 넓힐 때 입력 연결부만 바꾸기 위해서입니다.

### Android microphone test app (`mictest/`) / Android 수음 검증 앱 (`mictest/`)

A tool that measures the quality of each input path on phones and earbuds. The development PC has no Android SDK, so **it has not been built or run**. It is needed in the MVP, which handles earbud input.

폰과 이어폰의 입력 경로별 음질을 재는 도구입니다. 개발 PC에 Android SDK가 없어 **빌드와 실행을 확인하지 못했습니다**. 이어폰 입력을 다루는 MVP에서 필요합니다.

## 5. Test results / 시험 결과

Measured on the development PC with synthetic swing audio whose answers are known. These tests show whether the engine works as intended. They do not represent accuracy on real recordings.

개발 PC에서 정답을 아는 합성 스윙 음원으로 쟀습니다. 엔진이 의도대로 동작하는지 보는 시험이며, 실제 음반의 정확도를 뜻하지 않습니다.

| Item | Result |
| --- | --- |
| Model conversion | Output differs from the original by less than 0.00001 |
| Preprocessing | Differs from the original by at most 0.00002 |
| Tempo and beats | Correct in all 7 songs with drums (80–255 BPM). The 1 song without drums was read at half tempo |
| Automatic beat 1 | Only 2 of 7 songs stayed correct to the end. Errors were usually beats 1 and 3 swapped |
| After correction with the buttons | Beats and bar numbers held to the end of the test in all 8 songs |
| Change notice | All 34 display changes were correct in 32-bar AABA at 225 BPM |
| Start of the count | 5–6 seconds after sound comes in |
| One model run | About 0.17 s on the GPU, about 0.47 s on the CPU (target: within 0.5 s) |
| Screen delay behind the beat | About 0.03–0.06 s |

| 항목 | 결과 |
| --- | --- |
| 모델 변환 | 원본과 출력 차이 0.00001 미만 |
| 전처리 | 원본과 최대 차이 0.00002 |
| 템포와 박 | 드럼 있는 7곡(80~255 BPM) 모두 맞음. 드럼 없는 1곡은 템포를 절반으로 잡음 |
| 첫 박 자동 판단 | 7곡 중 2곡만 끝까지 맞음. 틀릴 때 대개 1박과 3박을 바꿔 잡음 |
| 버튼으로 고친 뒤 | 8곡 모두 박과 마디 번호가 시험 끝까지 유지 |
| 전환 예고 | 225 BPM, 32마디 AABA에서 표시가 바뀐 34번 모두 맞음 |
| 카운트 시작 | 소리가 들어온 뒤 5~6초 |
| 모델 한 번 실행 | GPU 약 0.17초, CPU 약 0.47초 (목표 0.5초 이내) |
| 화면이 박보다 늦는 시간 | 약 0.03~0.06초 |

The tests can be run again from `poc/test/`. The change notice and screen delay were measured separately in the browser by feeding synthetic audio in place of the microphone, and are not part of the automated test.

시험은 `poc/test/`에서 다시 돌릴 수 있습니다. 전환 예고와 화면 지연은 브라우저에서 합성 음원을 마이크 대신 연결해 따로 쟀고, 자동 시험에는 들어 있지 않습니다.

## 6. Known limits / 알려진 한계

- **Beat 1**: the automatic decision is often wrong. Synthetic audio gives weak cues for beat 1 and may be harder than real songs, so the engine was not tuned to it.

  **첫 박**: 자동 판단이 자주 틀립니다. 합성 음원은 첫 박의 단서가 약해 실제 곡보다 불리할 수 있어, 여기에 맞춰 조정하지 않았습니다.

- **Half tempo**: this happened in the song without drums, and at the start of some songs with drums. At 120 BPM it sometimes counted 60 at first and returned to 120 within about 15 seconds. "×2" under Adjust fixes it at once.

  **템포 절반**: 드럼이 없는 곡에서 나타났고, 드럼이 있는 곡도 시작할 때 가끔 나타났습니다. 120 BPM 곡을 처음에 60으로 세다가 15초 안에 120으로 돌아온 경우가 있습니다. "보정"의 "×2"를 누르면 바로 고쳐집니다.

- **Chorus start**: the user has to tap it. The current model reports only beats and beat 1, so automatic detection needs a different method.

  **코러스 시작**: 사용자가 눌러야 합니다. 자동 찾기는 AABA의 A1·A2·B·A3와 12마디 블루스의 세 구간을 제안하며, 구조 근거가 약하면 8마디·12마디 길이 후보를 표시합니다. 자동 구간 전환이 켜져 있으면(기본) 0.80 이상 후보가 경계에서 자동 적용되고, 끄면 기존 구조를 유지하며 수락 버튼으로 적용합니다. 새 구조의 시작점은 사용자가 정합니다. 실제 음반에서의 구간 정확도는 아직 검증하지 않았습니다.

- **Intros, interludes and repeats**: the notice drifts when a song departs from the selected form. Tapping again on the first beat of a new chorus fixes it.

  **전주, 간주, 반복 구간**: 고른 구조에서 벗어나면 예고가 어긋납니다. 새 코러스의 첫 박에서 다시 누르면 맞춰집니다.

- **Songs played without a gap**: the previous song's count continued for about 9 seconds before the new song was noticed. If the two tempos are similar, the previous chorus position remains and the user has to tap again.

  **쉬지 않고 이어지는 곡**: 새 곡을 알아채기까지 약 9초 동안 앞 곡의 카운트가 이어졌습니다. 두 곡의 템포가 비슷하면 앞 곡의 코러스 위치가 남으므로 다시 눌러야 합니다.

- **Meter**: only 4/4 is counted.

  **박자**: 4/4만 셉니다.

- **Screen**: it works only while the screen is on.

  **화면**: 켜 둔 상태에서만 씁니다.

## 7. Next steps / 다음 단계

| Stage | Estimated time | Question to answer |
| --- | --- | --- |
| POC | 3 weeks | Can it count bars correctly and announce changes in advance? |
| MVP | 6 weeks | Is it useful in actual practice sessions? |
| PRODUCT | 10 weeks | Can anyone use it on their own device? |

| 단계 | 기간(추정) | 확인할 질문 |
| --- | --- | --- |
| POC | 3주 | 마디를 맞게 세고 전환을 미리 알릴 수 있는가 |
| MVP | 6주 | 연습할 때 실제로 쓸 만한가 |
| PRODUCT | 10주 | 누구나 자기 기기에서 쓸 수 있는가 |

The estimates assume one developer. The first tasks in the POC are:

기간은 개발자 1명 기준입니다. POC에서 먼저 할 일은 다음과 같습니다.

1. Play real songs through a speaker and measure beat-1 accuracy on the PC. Candidates include Shiny Stockings (120 BPM), In The Mood (170), Flying Home (200) and Jumping At The Woodside (255). Blues and boogie-woogie songs will be chosen from those actually danced to.

   실제 곡을 스피커로 틀어 PC에서 첫 박 정확도를 잽니다. 후보는 Shiny Stockings(120 BPM), In The Mood(170), Flying Home(200), Jumping At The Woodside(255) 등이며, 블루스와 부기우기는 실제로 추는 곡에서 고릅니다.

2. Measure model speed and heat on an Android phone.

   Android 폰에서 모델 속도와 발열을 잽니다.

3. Check whether the earbuds keep the music connection while the device microphone is listening.

   본체 마이크로 듣는 동안 이어폰이 음악용 연결을 유지하는지 봅니다.

4. Judge Lindy Hop, Balboa, blues and boogie-woogie separately and decide whether to move on to the MVP. If beat 1 misses the target, starting with a tap on "This is 1" becomes the default.

   린디합, 발보아, 블루스, 부기우기를 따로 판정해 MVP로 갈지 정합니다. 첫 박이 목표에 못 미치면 "지금이 1"을 눌러 시작하는 방식을 기본으로 바꿉니다.

## 8. Open decisions / 결정이 필요한 것

- Which 2 blues songs and 2 boogie-woogie songs to use for testing

  시험에 쓸 블루스 2곡과 부기우기 2곡

- Whether the default form stays at 8 bars or follows the selected dance (recommended: follow the dance)

  기본 구조를 8마디로 둘지, 춤을 고르면 바뀌게 할지 (권장: 춤에 따라 변경)

- A mode that counts the dancers' 8-count instead of bars (recommended: add it in the MVP)

  마디 대신 춤의 8카운트를 세는 모드 (권장: MVP에 추가)

- Whether it should also work with live bands. Title search will probably not work for live performances

  라이브 밴드 앞에서도 쓸지. 현장 연주는 제목 검색이 안 될 가능성이 큽니다

- Whether use with the screen off can wait until PRODUCT

  화면을 끄고 쓰는 기능을 PRODUCT까지 미뤄도 되는지

- Whether it is for personal use or public release. This changes the cost of title search and the scope of legal review

  개인용인지 공개 배포용인지. 제목 검색 비용과 법률 검토 범위가 달라집니다

- Whether a Mac and test devices are available to build the iPhone and iPad apps

  iPhone, iPad 앱을 빌드할 Mac과 시험 기기가 있는지

## 9. Open source used and licenses / 쓴 오픈소스와 라이선스

| Name | Use | License |
| --- | --- | --- |
| [Beat This!](https://github.com/CPJKU/beat_this) | Beat and beat-1 model. The `small0` weights are converted to ONNX and included in this repository | MIT (`poc/model/LICENSE.beat_this.txt`) |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | Runs the model in the browser. Not included in this repository; downloaded with `poc/tools/get_runtime.py` | MIT |

| 이름 | 쓰는 곳 | 라이선스 |
| --- | --- | --- |
| [Beat This!](https://github.com/CPJKU/beat_this) | 박과 첫 박 모델. `small0` 가중치를 ONNX로 변환해 저장소에 포함 | MIT (`poc/model/LICENSE.beat_this.txt`) |
| [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) | 브라우저에서 모델 실행. 저장소에 넣지 않고 `poc/tools/get_runtime.py`로 받음 | MIT |

The Beat This! repository notes that some of its training data is copyrighted or under restrictive licenses, and leaves it to users to judge the effect. This must be checked before a public release.

Beat This! 저장소는 학습 자료 일부에 저작권이 있거나 제한된 라이선스가 걸려 있으니 쓰는 사람이 영향을 판단하라고 안내합니다. 공개 배포 전에 확인해야 합니다.
