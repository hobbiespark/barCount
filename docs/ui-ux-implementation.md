# UI benchmark and what the POC page adopted / UI 벤치마크와 POC 화면에 반영한 것

This document follows the [UI/UX strategy v2](ui-ux-strategy-v2.md) (Korean). It records which products were checked again, what was borrowed, where the page differs from the strategy, and what is not verified yet. Checked on 2026-12-30.

이 문서는 [UI/UX 전략 v2](ui-ux-strategy-v2.md)를 잇습니다. 다시 확인한 제품, 가져온 것, 전략과 다르게 만든 부분, 아직 확인하지 못한 것을 적습니다. 확인일은 2026-12-30입니다.

## 1. Conclusion / 결론

No product we checked listens through the microphone and also announces the next chorus or phrase change in swing music. The screen therefore gives priority to two things: the current count, and the bars left until the next change.

마이크로 들으면서 스윙 음악의 다음 코러스나 프레이즈 전환까지 미리 알려 주는 제품은 확인한 범위에 없었습니다. 그래서 화면은 지금 카운트와 다음 전환까지 남은 마디, 두 가지를 가장 앞에 둡니다.

Products that count live all need a way to fix a wrong 1. We keep that control next to the count instead of hiding it in a menu.

실시간으로 세는 제품은 모두 틀린 1을 고치는 방법을 둡니다. barCount도 이 조작을 메뉴에 숨기지 않고 카운트 가까이에 둡니다.

## 2. Products checked / 확인한 제품

These are findings from product pages and their published screenshots. We did not install the apps or measure their accuracy.

제품 페이지와 공개된 화면 사진에서 확인한 내용입니다. 앱을 설치하거나 정확도를 재지는 않았습니다.

| Product | What the screen does | Adopted |
| --- | --- | --- |
| [8Count](https://play.google.com/store/apps/details?id=app.eightcount) (swing dancers' player) | One row per phrase, whole song on one screen, tap to fix the 1, ÷2 and ×2 | The whole chorus at a glance, bars grouped by 4 |
| [Ritmo](https://apps.apple.com/app/id6760730410) | Big number, highlights a phrase change shortly before it arrives, "Count from here" | Highlight from 2 bars before the change, pressing a section to set the position |
| [DanceCount](https://play.google.com/store/apps/details?id=org.dancecount.app) | Status with BPM, "This is my 1" beside "Shift", Stop at the bottom | "This is 1" beside 1↔3, start and stop always at the bottom |
| [ABCDancer](https://abcdancer.com/tools/salsa-bachata-counts) | One sentence of instructions, one Start button, cells grouped by 4 | One-line guidance and a single button before listening |
| [Dancetime](https://dancetimeapp.com/screens/en/count.webp) | One very large number and beat dots | One large number and a fixed row of 4 beats |
| [djay Phrase Meter](https://help.algoriddim.com/user-manual/djay-pro-mac/mixing/song-sections/phrase-meter) | Shows bars elapsed or bars remaining, with a strip of sections | Bars left, plus the section map |
| [Mixgraph](https://www.mixgraph.io/tools/phrase-counter) | Counts "one two three four, two two three four", says nothing is uploaded | A privacy notice before the first start |
| [SienteRitmo](https://toneseed.app/sienteritmo) | Says openly that live counting is experimental and can take the 5 for the 1 | "Check beat 1" when the page is not sure |

| 제품 | 화면의 특징 | 가져온 것 |
| --- | --- | --- |
| [8Count](https://play.google.com/store/apps/details?id=app.eightcount) (스윙 댄서용 플레이어) | 한 줄에 프레이즈 하나, 한 화면에 곡 전체, 눌러서 1 고치기, ÷2와 ×2 | 코러스 전체를 한눈에, 마디를 4개씩 묶기 |
| [Ritmo](https://apps.apple.com/app/id6760730410) | 큰 숫자, 프레이즈 전환 직전에 강조, "여기부터 세기" | 전환 2마디 전부터 강조, 부분을 눌러 위치 맞추기 |
| [DanceCount](https://play.google.com/store/apps/details?id=org.dancecount.app) | 상태와 BPM, "This is my 1" 옆의 "Shift", 맨 아래 멈춤 | "지금이 1" 옆의 1↔3, 시작과 멈춤은 늘 맨 아래 |
| [ABCDancer](https://abcdancer.com/tools/salsa-bachata-counts) | 안내 한 문장, 시작 버튼 하나, 4개씩 묶은 칸 | 듣기 전에는 한 줄 안내와 버튼 하나 |
| [Dancetime](https://dancetimeapp.com/screens/en/count.webp) | 아주 큰 숫자 하나와 박 점 | 큰 숫자 하나와 고정된 4박 표시 |
| [djay Phrase Meter](https://help.algoriddim.com/user-manual/djay-pro-mac/mixing/song-sections/phrase-meter) | 지난 마디나 남은 마디, 곡 부분의 띠 | 남은 마디와 부분 지도 |
| [Mixgraph](https://www.mixgraph.io/tools/phrase-counter) | "one two three four, two two three four"로 세기, 올리지 않는다는 안내 | 첫 시작 전에 보이는 개인정보 안내 |
| [SienteRitmo](https://toneseed.app/sienteritmo) | 실시간 카운트가 실험 기능이며 5를 1로 볼 수 있다고 밝힘 | 확실하지 않을 때 "첫 박 확인" 표시 |

## 3. What changed on the page / 화면에서 바뀐 것

- **Before listening**: one start button and one sentence. The old page showed ten disabled buttons first.

  **듣기 전**: 시작 버튼 하나와 안내 한 문장만 보입니다. 이전 화면은 누를 수 없는 버튼 열 개가 먼저 보였습니다.

- **Count**: one large number. Beat 1 shows the bar number in lime, and beats 2 to 4 show the beat. A row of 4 below it always shows the real beat position.

  **카운트**: 큰 숫자 하나입니다. 1박에는 마디 번호가 연두색으로, 2~4박에는 박 번호가 나옵니다. 아래 4칸은 실제 박 위치를 늘 보여 줍니다.

- **Next change**: the name of the next section and the bars left. It turns amber 2 bars before, and the last bar reads "On the next 1". It appears only after the user has set the start of the form.

  **다음 전환**: 다음 부분의 이름과 남은 마디를 보여 줍니다. 2마디 전부터 호박색이 되고 마지막 마디에는 "다음 첫 박에"로 바뀝니다. 사용자가 구조의 시작을 맞춘 뒤에만 나옵니다.

- **Song map**: AABA shows all 32 bars. Pressing A1, A2, B or A3 sets the current section.

  **곡 지도**: AABA는 32마디를 모두 보여 주고, A1, A2, B, A3을 눌러 지금 부분을 맞춥니다.

- **Adjust and Settings**: rarely used controls moved into sheets. Counting continues while a sheet is open, and the count stays visible above the Adjust sheet.

  **보정과 설정**: 가끔 쓰는 조작은 아래에서 올라오는 창으로 옮겼습니다. 창이 열려도 카운트는 계속되고, 보정 창 위로 카운트가 보입니다.

- **States**: the page now names each state (finding the beat, check beat 1, counting, no sound, error) and says what to do next. After an error it stops and clears the old count.

  **상태**: 박자 찾는 중, 첫 박 확인, 카운트 중, 소리 없음, 문제 발생을 구분하고 다음에 할 일을 알려 줍니다. 오류가 나면 멈추고 지난 카운트를 지웁니다.

- **Languages**: Korean and English. The page follows the browser language until the user picks one. Changing the language does not interrupt counting.

  **언어**: 한국어와 영어입니다. 직접 고르기 전에는 브라우저 언어를 따릅니다. 언어를 바꿔도 카운트가 끊기지 않습니다.

## 4. Differences from strategy v2 / 전략 v2와 다른 점

- **1↔3 is on the main screen**, not in the Adjust sheet. Mistaking beat 3 for beat 1 is a likely error of the engine, and one press fixes it.

  **1↔3을 보정 창이 아니라 첫 화면에** 두었습니다. 3박을 1박으로 보는 것이 엔진이 틀리기 쉬운 경우이고, 한 번 누르면 고쳐집니다.

- **Bars are grouped by 4 and AABA shows the whole chorus**, instead of only the current 8 bars.

  **마디를 4개씩 묶고 AABA는 코러스 전체를** 보여 줍니다. 지금의 8마디만 보여 주지 않습니다.

- **The idle mark and the hint share the places of the number and the change notice**, so the main parts stay in place when listening starts.

  **대기 표시와 안내 문장이 숫자와 전환 예고의 자리를 함께 씁니다**. 듣기를 시작해도 주요 부분의 자리가 유지됩니다.

Not included: confidence percentages, spoken counts, vibration and automatic form detection. The engine cannot support them reliably yet, so the page does not show controls for them.

넣지 않은 것은 신뢰도 퍼센트, 음성 카운트, 진동, 구조 자동 인식입니다. 아직 엔진이 믿을 만하게 뒷받침하지 못하므로 화면에도 두지 않았습니다.

## 5. What was checked / 확인한 것

Checked in a desktop browser with synthetic swing audio fed in as the microphone.

PC 브라우저에서 합성 스윙 음원을 마이크 입력으로 넣어 확인했습니다.

- **Displayed count**: at 200 BPM, 50 beat changes in a row showed the right number, 0.04 to 0.06 seconds after the beat. Drawing was driven by a timer for this check, because the test browser skipped frames.

  **표시된 카운트**: 200 BPM에서 연속 50번의 박 전환이 모두 맞았고, 박보다 0.04~0.06초 늦게 표시되었습니다. 시험용 브라우저가 화면 그리기를 건너뛰어, 이때는 타이머로 그리게 했습니다.

- **Controls**: every correction button, all six song forms, the section buttons, the "1" key, language change, sheets and focus return.

  **조작**: 모든 보정 버튼, 곡의 구조 여섯 가지, 부분 버튼, "1" 키, 언어 변경, 창 여닫기와 초점 복귀.

- **States**: silence, microphone refused, no microphone, missing model file, and starting again after an error.

  **상태**: 무음, 마이크 거부, 마이크 없음, 모델 파일 없음, 오류 뒤 다시 시작.

- **Sizes**: nothing overflows sideways from 320 to 1440 px wide or on a phone turned sideways, and the main buttons stay on screen.

  **크기**: 너비 320~1440px와 눕힌 폰 크기에서 옆으로 넘치는 것이 없고 주요 버튼이 화면 안에 있습니다.

- **Text**: http://localhost:8123/test/ui.html checks that both languages have every message and that song form positions are right.

  **문구**: http://localhost:8123/test/ui.html 에서 두 언어에 모든 문구가 있는지, 구조 안의 위치 계산이 맞는지 확인합니다.

Not checked yet: a real phone, a real microphone, real recordings, screen readers, and reading the screen from a distance while dancing.

아직 확인하지 못한 것은 실제 폰, 실제 마이크, 실제 음반, 화면 낭독기, 그리고 춤추면서 떨어져서 보는 상황입니다.
