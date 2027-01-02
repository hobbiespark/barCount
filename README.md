# barCount

barCount listens to the music around you and counts from 1 to 8 across two bars. The bar number and the first-beat star are shown separately.
It is aimed mainly at swing jazz, Lindy Hop, Balboa, blues and boogie-woogie.

주변에서 나는 음악을 듣고 두 마디를 1~8로 셉니다. 마디 번호와 첫 박의 별표는 위에 따로 표시합니다.
주로 스윙 재즈, 린디합, 발보아, 블루스, 부기우기를 대상으로 합니다.

The project is at the **POC** stage: a single web page that tests whether it can count bars correctly and announce chorus changes in advance.
The requirements, the reasoning behind the decisions, the test results and the remaining work are in the [project summary](docs/summary.md).

지금은 **POC** 단계입니다. 웹 페이지 하나로 마디를 맞게 세고 코러스 전환을 미리 알릴 수 있는지 확인합니다.
요구사항, 판단 근거, 시험 결과, 남은 일은 [종합 정리](docs/summary.md)에 있습니다.

## Run the POC / POC 실행

You need Python 3 and Chrome or Edge.

필요한 것: Python 3, Chrome이나 Edge.

Download the runtime once (ONNX Runtime Web, about 35 MB).

처음 한 번만 실행 파일(ONNX Runtime Web, 약 35 MB)을 받습니다.

```powershell
python poc/tools/get_runtime.py
```

Start the server, then open http://localhost:8123 in the browser.

서버를 켜고 브라우저에서 http://localhost:8123 을 엽니다.

```powershell
python poc/serve.py
```

The page is available in Korean and English. It follows the browser language, and you can change it at the top.

화면은 한국어와 영어로 볼 수 있습니다. 브라우저 언어를 따르며 위쪽에서 바꿀 수 있습니다.

1. Press "Start listening" and allow the microphone. Audio is analyzed on your device only. It is never saved or sent anywhere.

   "듣기 시작"을 누르고 마이크를 허용합니다. 소리는 기기 안에서만 분석하며 저장하거나 보내지 않습니다.

2. Play music through a speaker. The count appears after about 5 seconds.

   스피커로 음악을 틉니다. 5초쯤 뒤 카운트가 나옵니다.

3. If beat 1 is wrong, press "This is 1" on the 1 of the music. If beats 1 and 3 are swapped, press "1↔3".

   첫 박이 틀리면 음악의 1에 맞춰 "지금이 1"을 누릅니다. 1박과 3박이 바뀐 것이면 "1↔3"으로 고칩니다.

4. If it counts at half or double the tempo, open "Adjust" and press "×2" or "÷2".

   템포를 절반이나 두 배로 세면 "보정"을 열고 "×2"나 "÷2"를 누릅니다.

5. Choose the song form above the number and tap "New phrase start" or "New chorus start" when you hear its first beat. The page then shows how many bars are left until the next change. The menu starts on **Auto find** (`auto`): the page listens and proposes a form (AABA or 12-bar blues with an estimated section, a repeating form, or a simpler 8- or 12-bar phrase). With **Settings > Automatic form switch** on (the default), a candidate with confidence 0.80 or higher applies by itself at a section boundary; with the switch off, the candidate stays on screen and waits for the accept button. Pick another form in the menu at any time: it restores and fixes that form at once and stops auto finding, and the choice stays for the visit.
   With 32-bar AABA, press A1, A2, B or A3 to set the current section. **Auto find** can suggest AABA or 12-bar blues with an estimated section, or a simpler 8- or 12-bar phrase. With automatic switching on it applies 0.80 or higher at the boundary; with it off, the current form and timing stay until you accept. Set the start yourself after changing forms.
   While Auto find is on, the line under the menu shows the bars collected toward the next milestone (16 bars for the minimum history, 32 for one AABA chorus), the bars left after a manual correction, or the closest candidate marked unconfirmed. The **Studio / live** choice on that line keeps the original recording thresholds in Studio (default); Live raises the harmonic share of bar similarity, lowers the energy/timbre share, relaxes the repeat and AABA/blues gates, holds the last stable suggestion through a briefly unstable downbeat or tempo change, and shortens the manual hold from 32 to 16 bars. Automatic switching never applies a candidate below 0.80, never changes the form mid-cycle, and stops as soon as you pick a form yourself.

   숫자 위에서 곡의 구조를 고르고 첫 박이 들릴 때 "새 프레이즈 시작" 또는 "새 코러스 시작"을 누르면, 다음 전환까지 남은 마디를 알려 줍니다.
   메뉴는 **자동 찾기**(`auto`)로 시작합니다. 음악을 들으며 AABA·12마디 블루스와 추정 구간, 반복 구조, 또는 8마디·12마디 프레이즈를 제안하고, **설정 > 자동 구간 전환**이 켜져 있으면(기본) 근거 0.80 이상 후보를 구간 경계에서 수락 없이 자동으로 적용합니다. 끄면 후보가 화면에 남고 수락 버튼을 누를 때까지 현재 구조(8마디 프레이즈)와 카운트를 유지합니다. 구조는 메뉴에서 언제든 직접 고를 수 있고, 직접 고르면 그 구조로 바로 복구·고정되며 자동 찾기는 멈춥니다. 고른 값은 이번 방문 동안 유지됩니다.
   32마디 AABA에서는 A1, A2, B, A3을 눌러 지금 부분을 맞출 수 있습니다. **자동 찾기**는 AABA·12마디 블루스와 추정 구간, 또는 8마디·12마디 프레이즈를 제안합니다. 자동 전환을 켜면 0.80 이상 후보가 경계에서 자동 적용되고, 끄면 수락 버튼을 누를 때까지 현재 구조와 카운트를 유지합니다. 구조를 바꿨다면 시작점을 직접 맞추세요.
   자동 찾기를 켜면 메뉴 아래 줄에 다음 기준까지 모은 마디(최소 이력 16마디, AABA 한 코러스 32마디), 수동 보정 뒤 남은 마디, 문턱에 못 미친 가장 가까운 후보가 “후보 미확정”으로 표시됩니다. 같은 줄의 **음원 / 라이브** 선택에서 음원(기본)은 기존 음원 문턱을 그대로 쓰고, 라이브는 마디 유사도의 화성 비중을 높이고 에너지·음색 비중을 낮추며 반복·AABA·블루스 문턱을 완화하고, 첫 박이 잠시 흔들리거나 템포가 바뀌는 동안 직전 안정 제안을 유지하며, 수동 보정 뒤 보류를 32마디에서 16마디로 줄입니다. 자동 전환은 0.80 미만 후보를 적용하지 않고 코러스 중간에 구조를 바꾸지 않으며, 구조를 직접 고르면 즉시 멈춥니다.

6. Taps use a 250 ms offset. If you hear the music over Bluetooth, turn on "Listening over Bluetooth" in Settings to use 550 ms. Use Adjust to move the count by half a beat or one beat. Undo a tap within 3 seconds with the Undo button or `U`.

   탭에는 기본 250ms 지연 보정을 적용합니다. Bluetooth로 음악을 듣는 경우 설정에서 "Bluetooth로 음악 듣는 중"을 켜면 550ms를 적용합니다. 보정 창에서 반 박이나 한 박씩 맞출 수 있습니다. 탭은 3초 안에 되돌리기 버튼이나 `U` 키로 취소할 수 있습니다.

### Open it on an Android phone / Android 폰에서 열기

Browsers allow microphone access only on https addresses or localhost. Over USB, the phone can use the PC's localhost.

브라우저는 https 주소나 localhost에서만 마이크를 허용합니다. USB로 연결하면 PC의 localhost를 폰에서 쓸 수 있습니다.

1. Turn on USB debugging in the phone's developer options and connect the phone to the PC.

   폰에서 개발자 옵션의 USB 디버깅을 켜고 PC에 연결합니다.

2. In Chrome on the PC, open `chrome://inspect/#devices`, add `8123` and `localhost:8123` under "Port forwarding", and enable it.

   PC의 Chrome에서 `chrome://inspect/#devices`를 열고 "Port forwarding"에 `8123`, `localhost:8123`을 넣은 뒤 켭니다.

3. In Chrome on the phone, open `http://localhost:8123`.

   폰의 Chrome에서 `http://localhost:8123`을 엽니다.

### Test the engine / 엔진 시험

http://localhost:8123/test/ runs the whole engine on synthetic swing audio with known answers. It takes about a minute.
It shows whether the engine still works. It does not measure accuracy on real recordings.
Add `?engine=cpu` to the address to run without the GPU.

http://localhost:8123/test/ 는 정답을 아는 합성 스윙 음원으로 엔진 전체를 시험합니다(약 1분).
엔진이 망가지지 않았는지 보는 용도이며, 실제 음반의 정확도를 뜻하지는 않습니다.
주소에 `?engine=cpu`를 붙이면 GPU 없이 돌립니다.

### Unit tests / 단위 시험

Node 18 or later runs the clock, tracker, tuning log and page-text checks without a browser or the model. It takes a few seconds.

브라우저나 모델 없이 Node 18 이상으로 박 시계, 추적기, 조정 기록, 화면 문구를 시험합니다. 몇 초면 끝납니다.

```powershell
node poc/test/units.mjs
```

What it covers: the adaptive fast tracing (before and after settling, high and low confidence, slow devices, user locks) and the opt-in tuning log (off by default, ring buffer cap, JSON export, saved choice).

확인하는 것: 적응형 빠른 추적(안정화 전후, 높은·낮은 신뢰도, 느린 기기, 사용자 잠금)과 옵트인 조정 기록(기본 꺼짐, 링 버퍼 상한, JSON 내보내기, 저장된 선택).

To compare the engine test with and without the fast cadence, add `?adaptive=0` to the test address.

전체 엔진 시험에서 빠른 간격을 켰을 때와 껐을 때를 비교하려면 주소에 `?adaptive=0`을 붙입니다.

http://localhost:8123/test/ui.html checks the Korean and English text and the song form positions. It finishes right away.

http://localhost:8123/test/ui.html 은 한국어와 영어 문구, 곡의 구조 위치 계산을 확인합니다. 바로 끝납니다.

## Folder structure / 폴더 구성

```
poc/
  index.html, styles.css, src/ui/   User interface
  src/engine/                       Counting engine (preprocessing, model, beat estimation, beat clock, song form)
  src/io/                           Microphone input
  model/                            Beat This! small converted to ONNX, and the mel filter bank
  test/                             Tests with synthetic audio
  tools/                            Model conversion and runtime download
docs/summary.md                     Project summary
docs/music-structure-auto-detection-strategy-v2-2027-01-02.md  Music structure auto-detection strategy v2
docs/ui-ux-implementation.md        UI benchmark and what the page adopted
mictest/                            Android microphone test app (Java)
```

```
poc/
  index.html, styles.css, src/ui/   화면
  src/engine/                       카운트 엔진 (전처리, 모델 실행, 박 추정, 박 시계, 곡의 구조)
  src/io/                           마이크 연결부
  model/                            Beat This! small을 변환한 ONNX 모델과 멜 필터
  test/                             합성 음원 시험
  tools/                            모델 변환, 실행 파일 받기
docs/summary.md                     종합 정리 문서
docs/music-structure-auto-detection-strategy-v2-2027-01-02.md  정밀 음악구조 자동 감지 전략 v2
docs/ui-ux-implementation.md        UI 벤치마크와 화면에 반영한 것
mictest/                            Android 수음 검증 앱 (Java)
```

The model is `small0` from [Beat This!](https://github.com/CPJKU/beat_this) (MIT), converted with `poc/tools/export_model.py`.

모델은 [Beat This!](https://github.com/CPJKU/beat_this)(MIT)의 `small0`을 `poc/tools/export_model.py`로 변환한 것입니다.

## Version / 버전

The version uses three zero-padded numbers, `000.MMM.PPP`, the same scheme as RallyScope (current: `000.001.000`).
`poc/src/version.js` is the single source of truth; `poc/package.json` and the Settings screen must match it.
The number has three parts: major (first 3 digits) rises when the counting model or stored data stops being compatible; minor (middle 3 digits) rises when a user-visible feature is added; patch (last 3 digits) rises for fixes and internal work.

버전은 RallyScope와 같은 3자리 zero-padded 체계 `000.MMM.PPP`를 씁니다(현재 `000.001.000`).
`poc/src/version.js`가 단일 진실 공급원이며, `poc/package.json`과 설정 화면이 이 값과 같아야 합니다.
버전은 세 부분입니다: major(앞 3자리)는 카운트 모델이나 저장 데이터가 호환되지 않을 때, minor(가운데 3자리)는 사용자가 보는 기능을 추가했을 때, patch(뒤 3자리)는 기능 추가 없는 수정과 내부 작업에서 올립니다.

## Writing conventions / 작성 규칙

This repository is public, so descriptions are written in English first and Korean second. This applies to documents, code comments, commit messages and pull requests.

공개 저장소이므로 설명은 영어를 먼저, 한국어를 나중에 씁니다. 문서, 코드 주석, 커밋 메시지, PR 설명에 모두 적용합니다.

- Documents: each English paragraph is followed by its Korean paragraph.

  문서: 영어 단락 바로 뒤에 같은 내용의 한국어 단락을 둡니다.

- Code comments (`//`, `/* */`, `#`): the English lines come first, then the Korean lines.

  코드 주석(`//`, `/* */`, `#`): 영어 줄을 먼저, 한국어 줄을 나중에 씁니다.

```js
// Seconds. Scoring starts after this.
// 초. 이 뒤부터 채점
const WARMUP = 9;
```

## mictest

An Android app that measures which input paths are usable on real phones and earbuds. It is needed for the stage that uses the earbud microphone.
It has not been built or run yet.

실제 폰과 이어폰에서 어떤 입력 경로가 쓸 만한지 재는 Android 앱입니다. 이어폰 마이크를 쓰는 단계에서 필요합니다.
아직 빌드와 실행을 확인하지 못했습니다.

The app is in Korean, so its labels are given in parentheses below.

### What mictest checks / mictest가 확인하는 것

| Question | How to check |
| --- | --- |
| How good does music sound through the earbud microphone? | Set the input to the earbud microphone ("이어폰 마이크") and record |
| Can the phone microphone record while the earbuds play sound over Bluetooth? | Set the input to the built-in phone microphone ("폰 내장 마이크"), turn on count beeps while recording ("녹음 중 2초마다 카운트 비프 재생"), and record |
| Can the phone and earbud microphones be open at the same time? | Set the input to simultaneous recording ("동시 녹음") and record |
| Does the earbuds' call noise suppression cut into the music? | Record the same song with the phone microphone and the earbud microphone, then compare the energy in each band |

| 확인 항목 | 방법 |
| --- | --- |
| 이어폰 마이크로 음악이 어떤 음질로 들어오는가 | 입력을 "이어폰 마이크"로 두고 녹음 |
| Bluetooth 연결 중에도 폰 마이크로 수음하고 이어폰으로 소리를 낼 수 있는가 | 입력을 "폰 내장 마이크"로 두고 "녹음 중 2초마다 카운트 비프 재생"을 켠 채 녹음 |
| 폰 마이크와 이어폰 마이크를 동시에 열 수 있는가 | 입력을 "동시 녹음"으로 두고 녹음 |
| 이어폰의 통화용 소음 억제가 음악을 깎는가 | 같은 곡을 폰 마이크와 이어폰 마이크로 녹음해 대역별 에너지 비교 |

The app always requests 48 kHz mono. The file's sample rate is 48 kHz even if the input device actually opened at 8 kHz or 16 kHz,
so judge the real quality by the highest frequency that contains sound ("소리가 있는 최고 주파수") in the log.

녹음은 항상 48 kHz 모노로 요청합니다. 입력 장치가 실제로는 8 kHz나 16 kHz로 열렸더라도
파일의 샘플레이트는 48 kHz로 나오므로, 실제 음질은 기록에 찍히는
"소리가 있는 최고 주파수"로 판단합니다.

### Build and install / 빌드와 설치

You need Android Studio (with the Android SDK), JDK 17 or later, and a phone with Android 10 or later.

필요한 것: Android Studio(Android SDK 포함), JDK 17 이상, Android 10 이상 폰.

1. Open this folder in Android Studio.

   Android Studio에서 이 폴더를 엽니다.

2. Turn on USB debugging in the phone's developer options and connect the phone to the PC.

   폰에서 개발자 옵션의 USB 디버깅을 켜고 PC에 연결합니다.

3. Select the `mictest` run configuration and run it.

   실행 구성에서 `mictest`를 고르고 실행합니다.

To build from the command line, set the Android SDK path in `local.properties` or `ANDROID_HOME`.

명령줄로 빌드하려면 Android SDK 경로가 `local.properties`나 `ANDROID_HOME`에 잡혀 있어야 합니다.

```powershell
.\gradlew.bat :mictest:assembleDebug
```

The build is configured for Android Gradle Plugin 9.5.3, Gradle 9.9.3 and compileSdk 36.

빌드 설정은 Android Gradle Plugin 9.5.3, Gradle 9.9.3, compileSdk 36 기준입니다.

### How to use it / 사용 순서

1. Connect the earbuds to the phone and open the app. The log lists the input devices.

   이어폰을 폰에 연결하고 앱을 엽니다. 기록에 입력 장치 목록이 찍힙니다.

2. Play music through a speaker from another device, not from the phone.

   스피커로 음악을 틉니다. 폰에서 트는 것이 아니라 다른 기기에서 틉니다.

3. Record 20 seconds with each combination below. Using the same part of the same song makes them easier to compare.

   아래 조합으로 각각 20초씩 녹음합니다. 같은 곡의 같은 구간이면 비교가 쉽습니다.

   - Built-in phone microphone + MIC

     폰 내장 마이크 + MIC

   - Earbud microphone + VOICE_COMMUNICATION

     이어폰 마이크 + VOICE_COMMUNICATION

   - Earbud microphone + MIC

     이어폰 마이크 + MIC

   - Built-in phone microphone + MIC + count beeps on

     폰 내장 마이크 + MIC + "녹음 중 2초마다 카운트 비프 재생" 켬

   - Earbud microphone + VOICE_COMMUNICATION + count beeps on

     이어폰 마이크 + VOICE_COMMUNICATION + "녹음 중 2초마다 카운트 비프 재생" 켬

   - Simultaneous recording + MIC

     동시 녹음 + MIC

4. Press Share log ("기록 공유") to send the whole log.

   "기록 공유"로 기록 전체를 보냅니다.

5. The recordings are in the phone's `Music/barCount` folder.

   녹음 파일은 폰의 `Music/barCount` 폴더에 있습니다.

### What to look for in the log / 기록에서 볼 것

- **Input actually connected** ("실제 연결된 입력"): whether the recording really used the device you chose.

  **실제 연결된 입력**: 고른 장치로 정말 녹음됐는지

- **Highest frequency with sound** ("소리가 있는 최고 주파수"): about 4 kHz means narrowband call quality, and about 8 kHz means wideband call quality.

  **소리가 있는 최고 주파수**: 약 4 kHz면 협대역 통화 음질, 약 8 kHz면 광대역 통화 음질

- **Energy share by band** ("대역별 에너지 비율"): if the share below 250 Hz (kick, bass) is much lower than in the phone microphone recording, noise suppression has cut the low end.

  **대역별 에너지 비율**: 250 Hz 아래(킥, 베이스)가 폰 마이크 녹음보다 크게 낮으면 소음 억제가 저음을 깎은 것

- **Simultaneous recording result** ("동시 녹음 판정"): whether the two recordings were connected to different inputs.

  **동시 녹음 판정**: 두 녹음이 서로 다른 입력에 연결됐는지
