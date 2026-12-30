# UI benchmark and implementation / UI 벤치마크 및 구현

Companion to [strategy v2](ui-ux-strategy-v2.md). Evidence rechecked on 2026-12-30. Public official descriptions/manuals were reviewed; the apps were not installed or tested. This is not proof of effectiveness or market exclusivity.

[전략 v2](ui-ux-strategy-v2.md)의 구현 및 근거 감사 문서. 2026-12-30 공식 제품 설명·매뉴얼을 재확인했다. 앱 설치·정확도 측정·사용자 연구는 하지 않았다. 시장 전체에 유사 제품이 없다는 뜻도 아니다.

## 1. Evidence review / 근거 재검증

| Reference | Verified scope / 확인한 범위 | Decision / 적용 |
| --- | --- | --- |
| [DanceCount](https://play.google.com/store/apps/details?id=org.dancecount.app) | Live microphone, BPM, user-set starting beat and one-beat shift; count voice language is not necessarily UI language. / 마이크, BPM, 첫 박 수동 지정 및 한 박 이동 | Direct reference for beat correction. It does not establish that 1↔3 must be a main action. / 첫 박 보정은 유지, 1↔3은 보정 창 |
| [ABCDancer](https://abcdancer.com/tools/salsa-bachata-counts) | Live browser 1–8 count, Start and microphone permission, multilingual site. / 웹 마이크 1–8 카운트, 시작 및 권한, 다국어 웹 | Large count and simple start; not evidence for musical phrase length. / 카운트 중심, 간단한 시작 |
| [Dancetime](https://dancetimeapp.com/) | Live recognition of known songs, count-only mode and eight-beat strip. / 곡 인식 기반, 숫자 모드와 8박 표시 | Large digits and beat position; our four-beat rail comes from barCount's 4/4 model, not an identical engine. / 숫자와 박 위치만 차용 |
| [8Count](https://apps.apple.com/dz/app/8count-swing-dance-practice/id6847598036) | Swing practice **player**, each grid cell is a dancer's 8-count (two 4/4 bars). / 스윙 연습 플레이어, 칸은 8카운트(4/4 두 마디) | Structure overview only. Four-bar grouping and 32 musical bars are our own layout/form choices, not a direct copy. / 전체 구조만 참고 |
| [Ritmo](https://apps.apple.com/pl/app/ritmo-bachata-salsa-counts/id6760730410) | Imported song analysis, 8-count grid, manual starting point. / 가져온 음원 분석, 8카운트 그리드, 시작점 보정 | Explicit starting point. No verified exact two-bar warning interval; do not attribute ours to Ritmo. / 시작점 지정 참고, 2마디 경고 근거 없음 |
| [djay Phrase Meter](https://help.algoriddim.com/user-manual/djay-pro-mac/mixing/song-sections/phrase-meter) | Track sections and elapsed/remaining bars, two decks. / 덱에 불러온 곡의 구간, 경과·잔여 마디 | Remaining bars and section strip, not live microphone structure detection. / 남은 마디 및 구간 표시 참고 |
| [Mixgraph](https://www.mixgraph.io/tools/phrase-counter) | Local imported-file analysis, no upload according to the provider. / 파일 분석, 제공업체의 미업로드 설명 | Privacy communication pattern only; not a live microphone benchmark. / 개인정보 안내 형식만 참고 |
| [SienteRitmo](https://toneseed.app/sienteritmo) | Local live beat counting and tap on the 1. / 기기 내 라이브 박자 분석 및 수동 첫 박 | Correction and local analysis; current official page does not substantiate the specific 5-vs-1 claim. / 보정 및 로컬 분석, 5와 1 혼동 특정 주장은 삭제 |

## 2. UI decisions / 화면 적용

- **Count / 카운트:** Keep one large number, with the musical bar number on beat 1 and the beat number otherwise. The four-beat rail disambiguates the displayed number. / 큰 숫자와 4박 표시 유지.
- **Beat vs form / 첫 박과 구조:** “Beat 1” (keyboard 1) corrects only the beat and clears the form anchor. “Phrase start” or “Chorus start” explicitly anchors the selected form. AABA labels mark the first beat of that section, rather than preserving an unknown within-section position. / 첫 박과 프레이즈·코러스 시작을 분리하고 AABA 버튼은 해당 구간 시작점으로 지정한다.
- **Prediction / 전환 예고:** The map remains neutral until a form anchor exists. Relative bar counts are labeled as such. Changing the form or correcting beat/tempo clears the structural anchor; a new explicit start is needed. The amber threshold of two bars is a product hypothesis, not a benchmark-validated optimal interval. / 구조 미정렬 상태에는 예고와 위치 강조 숨김. 구조 변경·박/템포 보정 시 재정렬 필요. 2마디 전 경고는 검증할 가설.
- **Controls / 조작:** Keep Start/Stop and the two frequent marking actions accessible; 1↔3, ±1 beat, half-beat and tempo correction are in Adjust. / 주요 조작은 하단, 1↔3 등은 보정 창.
- **Language / 언어:** Korean/English, automatic browser preference then persisted explicit choice. / 한국어·영어, 브라우저 언어 및 사용자 선택 유지.
- **Guidance / 안내:** No fixed time promise for detection. “No sound” and microphone errors offer a next step. Privacy text refers to local audio analysis, not a claim of zero network traffic. / 감지 시간 보장 문구 삭제, 오류 행동 안내, 기기 내 분석 범위만 설명.

## 3. Validation scope / 검증 범위

The prior implementation (PR #4) reported desktop synthetic-input tests, including the displayed count at 200 BPM, controls, errors and responsive widths. Those are historical results on that revision, not evidence that real recordings, phones, microphone timing, distant legibility or users have been validated. See the PR history for the previous report.

이전 구현(PR #4)은 합성 입력 PC 브라우저 테스트를 보고했다. 해당 리비전의 결과이며 실제 음악·휴대폰·마이크·춤추며 떨어져 보는 환경·사용자 경험을 검증한 것은 아니다.

Regression checks: `poc/test/ui.html` verifies translation keys, language selection, form position and independent beat/form anchoring. Live detection accuracy, exact warning lead time, and whether the current AABA map is easy to read while dancing remain open.

회귀 검증: `poc/test/ui.html`에서 번역 키, 언어 선택, 구조 위치, 첫 박/구조 독립 정렬을 확인한다. 실제 감지 정확도·경고 최적 시점·AABA 가독성은 후속 검증 대상이다.
