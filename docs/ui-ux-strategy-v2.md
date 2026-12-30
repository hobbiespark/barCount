# barCount Web UI/UX 벤치마킹 및 리디자인 전략 v2.0

- 날짜: 2026-12-30
- 대상: [hobbiespark/barCount](https://github.com/hobbiespark/barCount), POC 웹
- 이전안: `barCount_UIUX_Strategy_v1_2026-12-30.md` (보존)
- 권장 저장소 위치: `docs/ui-ux-strategy-v2.md`
- 후속 산출물: Rhythm Rail 독립형 UI 프로토타입 (본 PR 제외; 실제 엔진 연결 전 디자인 검증용)
- 상태: 벤치마킹 기반 설계안. 기능 코드 수정·배포 및 경쟁 앱의 기기 실사용 검증은 수행하지 않았다.

## 1. Executive decision

**Music is the input. Count is the interface. Structure is the advantage.**

barCount는 메트로놈이 아니다. 지정된 템포의 소리를 생성하는 대신 주변 음악의 박자에 따라 마디를 세고, 사용자가 정한 구조와 시작점을 바탕으로 다음 프레이즈/코러스 전환을 예고한다. Swing Jazz, Lindy Hop, Balboa, Blues, Boogie-woogie가 주요 대상이다.

- 기본 화면을 개발 진단용 대시보드에서 글랜스형(한눈에 읽는) 리듬 도구로 전환.
- 가장 가까운 경쟁 대상은 DanceCount 및 ABCDancer. Dancetime, SienteRitmo의 댄서 UX, Soundbrenner의 조작 위계, rekordbox의 구간 표현을 조합한다.
- 경쟁 앱의 화면·브랜드·아이콘·레이아웃을 복제하지 않는다. 개별 제품에서 실용적인 UX 패턴만 추출해 독자적인 **Rhythm Rail / Midnight Stage**라는 시각 언어로 구현한다.
- 기존 POC의 자동 첫 박 불확실성은 화면에서 가려서는 안 된다. 음악 분석 성공, 첫 박 확인, 구조 정렬은 서로 다른 상태다.
- P0: 기존 웹만 개선한다. 기존 엔진과 조작의 의미/타이밍을 보존하고 한국어·영어를 완전 대응한다.
- P1 이후: 일본어·베트남어 등 검증 가능한 언어 추가, 집중 화면/댄스 8카운트는 검토 후 별도 구현. 음성/이어폰/곡 식별/자동 구조 인식은 기존 로드맵의 독립 과제.

## 2. 조사 방법과 증거 수준

2026-12-30 공개 제품 페이지, 공식 매뉴얼과 앱 스토어 설명, 공개 스크린샷 및 기존 barCount 코드/문서를 비교했다. 본 비교는 기능 명세 및 UI 관찰이지 성능·사용성 실험이 아니다. 유료 앱 설치, 실제 음원 재생, 센서 정확도, 모든 화면 및 로컬라이제이션 품질은 검증하지 않았다.

증거 등급:
- **A**: 공식 페이지/스토어 설명 + 실제 공개 화면의 이미지 확인.
- **B**: 공식 페이지/스토어 설명 및 공식 스크린샷 설명·메뉴 구조 확인. 모든 화면 픽셀은 확인하지 않음.
- **C**: 공식 문구 위주. 화면의 상세 시각 판단은 하지 않음.

선정 기준: (1) 주변음 입력·실시간 카운트, (2) 스윙/댄스에의 적용 가능성, (3) 마디 또는 구간 구조, (4) 동작 중 글랜스·탭 조작, (5) 복잡한 기능의 점진적 노출, (6) 웹 구현 전환성/다국어. 점수나 순위는 이용자 수·품질·평점이 아닌 내부 설계 적합성에 관한 정성적 평가다.

### 2.1 직접 경쟁 및 인접 경쟁 (12개)

| 제품/증거 | 입력·핵심 기능 | 화면/인터랙션에서 확인한 패턴 | barCount 적용 | 채택 수준 |
|---|---|---|---|---|
| **DanceCount** [S1] A | 마이크 실시간 감지, 댄스 패턴, 음성/시각 카운트, 사용자 1번, 타이밍 보정, 로컬 분석(개발자 설명) | 공개 이미지: 원형 박 진행, 큰 중앙 숫자, 상태와 BPM, 하단의 첫 박 지정 및 이동, 설정 내 언어·테마·보정 | 첫 박 버튼 상시 접근, 입력·템포 보정 독립 패널, 상태/정지/현재 카운트. 링 형태는 복제하지 않음 | 최우선 |
| **ABCDancer** [S2] A | 웹/앱 Salsa·Bachata 실시간 1–8, 마이크 사용, 앱의 진동 | 공개 iPhone 화면은 큰 단일 숫자, 8칸 박 진행, BPM/지연/처리 위치, Stop을 표시. 웹에는 시작 안내와 언어 메뉴 | 큰 숫자, 박 레일, 최소 설정, 로컬 처리 고지, 직접 접근 가능한 웹 도구 | 최우선 |
| **Dancetime** [S3] A | 트랙 식별 기반 Salsa 카운트, Bachata 베타; Listen/Game 및 Count/Solo/Partner | Count 화면: 중앙 큰 숫자, 하단 8박 표시·보조 조작·정지, 모드 분리 | 카운트 화면 단순화, 선택 모드의 명확한 분리. 교육/게임은 현재 제외 | 높음 |
| **SienteRitmo** [S4] A | 연습 라이브 감지(실험적), 곡 모드, 수동 1, 다양한 라틴 리듬 | 라이브 화면에 BPM, 신호 상태, 8개 박 버튼, 따로 큰 첫 박 탭. 현재 공식 페이지에서 특정 1/5 오인 문구 재확인 불가 | 확정·미확정 구분, 수동 1, 상태에 따른 짧은 문구, 사용자의 통제권. 신호 강도와 정렬 상태 분리 | 최우선 |
| **8 Count AI** [S5] B | 가져온 음원/영상 분석, 박자 그리드, 큰 숫자 전체화면, 루프 | 공식 스토어 설명에서 큰 숫자/그리드와 조절 가능한 보기 확인 | 기본 4/4 보존, 집중 표시/8카운트 확장 시 참고. 자동 구조 분석과 파일 가져오기는 별도 기능 | 높음(표시) |
| **8 Count Studio** [S6] B | 가져온 음악/영상, 8카운트, 구간별 연습·섹션 편집 | 구간 시작/종료 수동 지정, 태블릿 분할 레이아웃, 섹션 중심 작업 | 구조 선택과 정렬의 명확한 조작, 모바일/태블릿에 적응. 편집 타임라인은 제외 | 중간 |
| **Counts: Dance Practice Mirror** [S7] B | 영상 연습, 탭 템포/첫 박, 대형 8카운트, Stand mode | 큰 카운트와 큰 버튼으로 거리 가독성을 우선, 8-count 위치 병기 | 집중 보기의 근거. 영상·카메라·녹화는 도입하지 않음 | 중간 |
| **liveBPM** [S8] A* | 마이크 기반 연속 BPM, 템포 히스토리 그래프 | 큰 BPM 숫자 및 선 그래프(공개 사용자 게시물 스크린샷; 앱 설명과 일치) | BPM 우측 보조 정보, 히스토리는 진단 영역 후보. BPM만의 메인 화면은 부적합 | 중간 |
| **The Metronome by Soundbrenner** [S9] A | 지정 템포의 재생, 악센트/서브디비전, 설정/보관 | 공식 홍보 화면: 큰 원형 조작/BPM, 작은 상단 설정, 하단 재생 및 탭, 명확한 강조 | 적은 주요 조작, 한정된 색상과 위계. 원형 조작과 하단 다중 탭은 불필요 | 높음 |
| **Pro Metronome** [S10] B | 지정 템포 재생, 악센트/시각 모드/무대 모드 | 공식 설명: 박·악센트 시각 표시 및 무대용 표시 | 절제된 첫 박 강조, 거리 모드. 전체 화면 고빈도 플래시/과잉 기능은 제외 | 중간 |
| **rekordbox** [S11] A | 트랙 분석, BPM/Grid 및 Phrase 분석/편집 | 공식 화면: 색·라벨로 구간을 연결한 수평 타임라인, 현재 위치와 다음 구조 구분 | AABA 구간 레일과 현재 구간의 마디 레일, 다음 전환 카운트다운. 파형/자동 구조 분석을 흉내내지 않음 | 최우선(차별 기능) |
| **Metronome Beats** [S12] C | 웹·앱의 템포, 박, Tap, 타이머 등 | 공식 설명에서 브라우저 직접 실행 및 일반적 단순 조작 제공 확인 | 웹 진입 최소화, 가입/다운로드 없는 POC. 자유 BPM 조절 재생 기능은 제외 | 보조 |

* liveBPM은 스토어 기능 설명을 공식 확인했으며 이미지 자료는 제3자 사용자 스크린샷이므로 최신 화면 여부는 확인하지 않았다.

### 2.2 제품 포지셔닝 매트릭스

표시: ● 해당 기능이 조사 자료에 명시됨, ◐ 인접 기능 또는 다른 입력 상황에 적용, — 자료에서 확인하지 못함(미지원으로 단정하지 않음).

| 제품 | 주변음 감지 | 큰 카운트/박 표시 | 수동 첫 박 | 구조 구간/전환 | 주요 적용 대상 |
|---|---|---|---|---|---|
| barCount 현 POC | ● | ● | ● | ● 사용자 설정 기준 전환 예고 | Swing·Blues |
| DanceCount | ● | ● | ● | — | 여러 댄스 |
| ABCDancer | ● | ● | — | — | Salsa·Bachata |
| Dancetime | ● 트랙 식별 | ● | ◐ 타이밍 탭/박 조정 | — | Salsa·Bachata |
| SienteRitmo | ● 실험적 | ● | ● | ◐ 라이브러리 곡 구간 | 라틴 댄스 |
| 8 Count AI | ◐ 파일 입력 | ● | — | ● 파일 분석 | 여러 댄스 |
| 8 Count Studio | ◐ 파일 입력 | ● | ● | ● 사용자 구간 | 안무 연습 |
| Counts | ◐ 영상 입력 | ● | ● | ● 사용자 구간 | 안무 연습 |
| liveBPM | ● | ◐ BPM 중심 | — | — | 연주/공연 |
| Soundbrenner | — | ● | ◐ 탭 템포 | — | 음악 연습 |
| Pro Metronome | — | ● | ◐ 탭 템포 | — | 음악 연습 |
| rekordbox | ◐ 트랙 분석 | ◐ 그리드 | ● 그리드 편집 | ● 구간 분석 | DJ |
| Metronome Beats | — | ◐ 시각 박 | ◐ 탭 템포 | — | 음악 연습 |

핵심 해석: **실시간 주변음 + 사용자가 맞춘 마디 카운트 + 다음 프레이즈 예고** 조합이 barCount의 우선 차별화 지점이다. 조사한 범위에 한정된 결론이며 세계 최초, 경쟁 제품의 기능 부재, 정확도 우위를 주장하지 않는다.

### 2.3 차용 결정 대장

| 패턴 | 근거 | 적합성 | 결정/적용 위치 |
|---|---|---|---|
| 중앙 대형 숫자 | ABCDancer·Dancetime·8 Count AI | 매우 높음 | P0. 현재 박에서 실제 카운트 숫자 표시 |
| 작은 박 레일 | ABCDancer·Dancetime·Soundbrenner | 매우 높음 | P0. 1–4 위치를 고정 그리드, 선택 위치·형태 구분 |
| 실시간 첫 박 지정 | DanceCount·SienteRitmo | 매우 높음 | P0. 기존 pointerdown 유지, 큰 고정 버튼 |
| 구조 레일 및 다음 전환 | rekordbox·8 Count Studio | 매우 높음 | P0. AABA/마디 레일, 다음 전환 카드. 수동 설정임을 명시 |
| 분석 상태를 짧게 표현 | DanceCount·SienteRitmo | 높음 | P0. 준비/분석/첫 박 확인/카운트/무음/오류 |
| 설정과 진단 분리 | DanceCount·Soundbrenner·liveBPM | 높음 | P0. 마이크, 미세 보정, 측정값. 오류만 기본 화면 |
| 언어·테마 선택 | DanceCount 설정(음성 언어), ABCDancer 웹 다국어, 8 Count AI 등 | 높음 | P0. 웹 UI 언어 ko/en. 음성 언어는 MVP의 별개 설정. P1 테마 검토 |
| 대형/집중 모드 | 8 Count AI·Counts·Pro Metronome | 높음 | P1. 기본 UI가 작은 화면에서 통과한 뒤 확대 보기 |
| 실시간 BPM 그래프·분석 파형 | liveBPM/rekordbox | 보통 | 보조 진단 후보. P0 메인 제외 |
| 링·앨범 이미지·발자국/영상·게임·플레이리스트 | 경쟁 앱 | 낮음 | 미채택. 목적 불일치/시각 복잡성/POC 미지원 |
| 음성·진동·이어폰 지연 보정 | DanceCount·SienteRitmo·Dancetime | 미래 높음 | 기능 로드맵 독립. 현재 UI에 작동하지 않는 토글 배치 금지 |

## 3. v1에서 변경한 결정

| 항목 | v1 | v2 최종 |
|---|---|---|
| 숫자 중심 | 마디 번호가 가장 큼, 박은 보조 | 현재 카운트 하나를 최우선, 현재 마디와 박 위치를 별도 레일로 명시 |
| 진행 표시 | 마디 진행 막대 | 마디 레일 + AABA일 때 섹션 레일만 추가; 전환 예고의 신뢰 상태 표시 |
| 보정 | 고급 패널 | 첫 박/구조 시작 지정은 핵심으로 고정; 나머지 보정을 시트로 이동 |
| UI 모드 | 메인 화면 단일 | Live 기본 + 조건부 보정/구조/설정 시트. 집중 보기 P1 검토 |
| 테마 | Midnight Stage 다크 | Stage Dark: 온화한 흑청록, 아이보리 숫자, 라임/앰버의 제한된 의미색 |
| 언어 | ko/en, P1 ja/vi | 유지. 언어명 자국어, 자동→수동 규칙, 길이/복수/접근성/실시간 상태 QA 명시 |
| 전환 상태 | 미확정 위치 — | 자동 박 추정 가능, 구조 시간축 미정렬은 명시적으로 구분. 미확정 전환은 표시하지 않음 |
| UX 근거 | 코드 중심 | 12개 공식 제품/공개 화면 비교 및 차용 결정 추적 |

## 4. 최종 UX 설계: Rhythm Rail

### 4.1 숫자 의미 (기능 보존 필수)

현 barCount는 마디마다 '1234 → 2234 → 3234…'처럼 첫 박의 숫자를 마디 번호로 바꿔 표기한다. 이를 1–4 반복 또는 1–8 스텝 카운트로 바꾸지 않는다.
- 큰 숫자: `count.beat === 1 ? place.shownBar : count.beat`. 예를 들어 7마디에서 1박일 때 7, 이후 2·3·4.
- 고정된 보조 레일은 1/2/3/4의 **실제 박 위치**를 나타낸다. 큰 7은 7번째 박이 아니다. 현재 마디 `7 / 8` 및 현재 박 1을 동시에 유지한다.
- 구조 없음 선택 시 마디 수는 계속 증가하며, 분모/진행 레일/전환 예고는 숨긴다. 세 자리 이상도 레이아웃이 깨지지 않게 글자 크기를 조정.
- 카운트 시작 전/정지/무음 후 리셋 상태는 큰 숫자 '—'. 가짜로 박을 진행시키지 않는다(후속 UI 프로토타입은 명시적으로 시뮬레이션으로 표시).
- 가급적 동일 위치 숫자만 바뀌도록 고정 너비와 tabular 숫자 사용.

### 4.2 모바일 기본 화면 정보 계층

```text
barCount                      [언어] [설정]
● 카운트 중/첫 박 확인         176 BPM

[32마디 AABA ▾]                (선택된 구조)

                 3
             BAR 07 / 08        (마디)
          [1] [2] [3] [4]       (현재 박)

    A1       A2       B       A3    (AABA 때만)
    ■ ■ ■ ■ ■ ■ ▣ □                 (현재 부분 8마디)
    다음 구간       B · 2마디 남음   (정렬된 경우만)

[       지금이 1       ] [보정]
[              듣기 멈춤              ]
```

- 상단: 브랜드 한 번, 단계 상태, BPM, 언어·설정 접근.
- 중앙: 대형 카운트 1개, 마디 숫자와 박 레일. 이미지/장식/광고/중복 제목 없음.
- 하단: 구조/전환은 실제 정보와 의미 있게 연결(상태에 따라 숨김). 설정만 펼치면 되는 조작은 보조로 이동.
- 하단 고정 또는 스티키 조작은 스크롤·safe area와 상호 충돌하지 않아야 함.
- 모바일의 기본 화면은 스크롤 없이 핵심 영역을 볼 수 있도록 최적화하되 작은 세로/확대에서는 스크롤 허용.
- 태블릿/PC: 중앙 집중형, 넓은 화면은 최대 720–820px. 진단은 눌렀을 때 보이는 우측 패널 허용. 가로 모드에서는 계기판과 조작 2열.
- 레퍼런스 이미지는 설계 근거일 뿐 실제 제품에 포함하지 않는다.

### 4.3 핵심 인터랙션 및 기존 기능 매핑

| 현재 DOM 기능 | 새 위치 | 기준 |
|---|---|---|
| `toggle` | 기본 하단 큰 버튼 | 마이크 시작/정지, 준비 중 비활성, 중복 요청 방지 |
| `one` | 카운트 시작 후 하단 | 첫 박만 보정하고 구조 정렬은 해제. pointerdown 및 키보드 1 유지 |
| `formStart` | 카운트 시작 후 하단 | 선택된 프레이즈/코러스의 시작을 별도로 지정. 구조 없음에서는 숨김 |
| `swap` | 보정 시트 첫 줄 | 1↔3 재정렬. 발생 빈도 및 최적 배치에 대한 사용자 검증 전까지 보정 시트 유지 |
| `back`, `forward`, `half` | 보정 시트 박 위치 행 | −1박/+1박/반 박 의미와 방향 보존 |
| `slower`, `faster`, `auto` | 보정 시트의 템포·자동 복귀 | ×½/×2/자동으로 복원. 현재 잠금 상태 함께 표시 |
| `form` | 메인 구조 칩→옵션 선택 | 4/8/16마디, 12마디 Blues, 32마디 AABA, 제한 없음 |
| `sections` | AABA 전용 구간 레일 | A1/A2/B/A3. 각 부분 시작에서 눌러 구조 시작점을 지정; 미정렬 상태에는 위치를 강조하지 않음 |
| `device`, `level`, `levelText` | 입력 설정 시트 | 마이크 변경 시 POC 세션 재시작 특성 알림, 레벨 dB 표시 |
| `notice` | 오류/문제 발생 시 기본 화면 | 경고와 구체적 복구. 기술 상세는 진단 |
| `stats` | Settings→Diagnostics | 기존 모델/장치/지연/추정값 유지 |

보정 시트는 열어도 백그라운드 카운트가 멈추지 않는다. 메뉴를 닫으면 원위치 포커스로 복귀. 중지 버튼은 상태별 일관된 위치. 앱을 닫거나 정지하면 실제 마이크 스트림과 wake lock을 해제한다. 기존 `worker.onerror` 등에서 오류 후 stale 숫자가 남을 수 있으므로 상태를 통합하고 진단한다.

### 4.4 상태·신뢰 설계

| 모드 | 화면에 표시할 내용 | 사용자 액션 |
|---|---|---|
| loading | 준비 중… / — | 기다림; 실패 시 도움 |
| ready | 준비 / — | 듣기 시작 |
| requesting | 마이크 연결 중… / — | 권한 허용 또는 취소 |
| detecting | 박자 찾는 중… / — | 음악을 재생/기다림 |
| counting, uncertain beat | 첫 박 확인 / 현재 추정 숫자·BPM | 첫 박 또는 보정 창의 1↔3 |
| counting, aligned beat, structure unknown | 카운트 중 / 전환: 시작점 맞추기 | 프레이즈/코러스 시작에서 지금이 1 |
| counting, form set | 카운트 중 / 다음 구간·남은 마디 | 필요 시 동기화·정지 |
| silent | 소리 없음 / — | 입력 확인 |
| stopped | 준비 / — | 다시 시작 |
| error | 실패 이유 1줄(마이크 권한 등) | 원인별 복구 및 진단 |

`clock.barConfidence`는 현재 내부 추정값으로 정확도 퍼센트가 아니다. '자동 신뢰 98%' 같은 가짜 정밀도를 쓰지 않는다. `clock.formSet`과 `place.bars`가 유효할 때만 카운트다운을 노출. 사용자가 맞춘 경우에도 구조가 실제 음악과 일치함을 보장하지 않는다. '설정한 구조 기준' 설명을 구조 도움말에서 유지. `barsLeft <= 2`는 앰버 강조, `barsLeft === 1`은 '다음 첫 박에'로 의미를 정확히 표현. 다음 구간 이름은 `nextIsTop`과 구조 ID로 번역한다. 구조 없음에서는 안내 생략.

## 5. 시각 디자인 시스템

방향: Midnight Stage에 부합하는 **차분한 흑청록 / 고대비 아이보리 / 단일 라임 강조**. 경쟁 제품의 원형 다이얼, 앨범 커버 배경, 라틴 댄서 일러스트 등은 사용하지 않는다.

| 역할 | 토큰 | 값 | 사용 |
|---|---|---|---|
| 바탕 | --bg | #0B1516 | 메인 배경 |
| 표면 | --surface | #142323 | 카드/시트 |
| 구분 | --line | #354745 | 경계선 |
| 기본 | --text | #F3F6EE | 숫자/본문 |
| 보조 | --muted | #B1C3BC | 레이블/비활성 |
| 리듬·주 조작 | --pulse | #C9F36B | 활성 박, 마디 정렬 액션 |
| 전환 임박 | --cue | #FFD184 | 남은 2마디/다음 첫 박 |
| 위험 | --danger | #FF9C9C | 권한/오류 |
| 어두운 잉크 | --ink | #102014 | 밝은 버튼 위 글자 |
| radius | --r | 14px / 20px | 버튼/시트 |
| spacing | --space | 8 / 12 / 16 / 24 / 32 | 일관된 간격 |

- 카운트: `clamp(104px, 38vw, 180px)` 예시. 320/390px 및 큰 수에서 clamp/자릿수 별 조정. 숫자 baseline 고정. 실제 폰에서 확인 후 값 최종 결정.
- 보조 숫자는 24–32px, 주요 버튼 16px+, 본문 15–16px. 아이콘은 단독 의미가 모호하면 라벨과 병기.
- 박 강조 색과 채움/경계/굵기 등 모양을 결합. 진행바 역시 현재 슬롯에 경계 표시. 비활성 텍스트/그래픽 대비를 확인. WCAG 2.2 AA, 일반 텍스트 4.5:1, 큰 텍스트·필수 UI 그래픽 3:1. 버튼 내부 대비 포함. 디자인 터치 타깃 44×44px 이상(해당 WCAG 기준은 예외가 있는 24px).
- 255 BPM 고속 음악에서도 전체 화면을 흰색으로 번쩍이거나 반복 확대하지 않는다. 현재 박 셀만 작은 영역에서 바뀌고 `prefers-reduced-motion` 준수. 큰 숫자의 변화는 단색 고정 위치로 유지.
- 웹 초기 로딩/로컬 오디오 처리 원칙을 훼손하지 않도록 외부 이미지·폰트 요청 없이 시스템 폰트 우선.

## 6. 카피 및 i18n

### 6.1 UI 카피 기준

| 의미 | 한국어 | English |
|---|---|---|
| start | 듣기 시작 | Start listening |
| stop | 듣기 멈춤 | Stop listening |
| ready | 준비 | Ready |
| loading | 준비 중… | Loading… |
| finding | 박자 찾는 중… | Finding rhythm… |
| aligned status | 카운트 중 | Counting |
| uncertainty | 첫 박 확인 | Check beat 1 |
| no sound | 소리 없음 | No sound |
| mark beat | 첫 박 | Beat 1 |
| mark form | 프레이즈/코러스 시작 | Phrase/Chorus start |
| short hint | 구조 시작의 1에 맞춰 누르기 | Tap on the first beat of the structure |
| adjust | 보정 | Adjust |
| next | 다음 구간 | Up next |
| next in | 2마디 남음 | 2 bars left |
| next boundary | 다음 첫 박에 | On the next downbeat |
| structure | 곡 구조 | Structure |
| no structure | 계속 세기 | Continuous count |
| settings | 설정 | Settings |
| input | 마이크 | Microphone |
| diagnostics | 진단 | Diagnostics |

원칙: 화면에 필요한 텍스트만 표시; 숫자/단위/상태를 축약하되 접근 가능한 설명으로 의미 유지. 권한 거부나 복구가 필요한 문제는 문장을 생략하지 않는다.

### 6.2 구현 규칙

- P0: ko/en, P1: ja/vi(기존 전략 계승, 실제 번역 QA 확보 뒤). 전세계 사용자를 목표로 언어 선택을 국기 대신 한국어/English/日本語/Tiếng Việt 자국어명으로 표현.
- 초기 선택: 사용자의 기존 선택 > navigator.languages의 지원 언어 매칭 > en. '시스템 언어' 옵션은 저장값 제거/갱신.
- HTML `lang`, 접근성 이름, 오류·권한·진단·구조 옵션 모두 번역. 선택한 언어로 리렌더하되 엔진·마이크·세션 재시작 금지.
- 숫자/BPM 포맷은 `Intl.NumberFormat` 활용(박/마디 카운트는 짧은 정수 표기 유지); 영어 singular/plural은 메시지 포맷/Intl.PluralRules 처리.
- 현 `form.js`의 한국어 label/unit/next 문자열은 의미 키로 분리. `locate()` 결과를 참조하는 테스트 및 `test/` 등 호출부 검색 후 동작 보존. `unitKey`, `nextSectionId`, `nextIsTop` 사용 권장.
- `setStatus()`, `setNotice()`, `setStat()`은 message id + arguments 및 raw error의 별도 표현. OS 마이크 장치명은 번역하지 않음.
- 추후 음성 카운트 언어는 UI 언어와 독립적으로 제공. 지원되지 않는 장치 음성의 처리/폴백은 MVP에서 정의. 현 POC의 버튼은 아직 추가하지 않는다.
- locale 키 동등성 테스트, 누락 fallback, pseudo locale 130~150% 길이, zh/RTL 등 미래 확장 시 방향 CSS 논리 속성 검토.

예시 파일 구조:
```text
poc/index.html
poc/styles.css
poc/src/ui/main.js          # 제어·모델 상태/워크플로우 유지
poc/src/ui/render.js        # 필요할 경우 렌더러 분리
poc/src/ui/i18n/index.js
poc/src/ui/i18n/locales/ko.js
poc/src/ui/i18n/locales/en.js
poc/src/engine/form.js      # 언어 중립 데이터로 마이그레이션
poc/test/                 # 기존 엔진 회귀 + UI 상태/locale 테스트
```

## 7. 접근성, 성능, 상호작용 위험

- `pointerdown` 첫 박 로직, 키보드 '1', 중복 탭 방지 유지. 마우스/키보드/터치에서 동일한 타이밍 및 단일 호출. 설정/텍스트 입력 중 단축키가 뜻하지 않게 작동하지 않도록 처리.
- `lastShown` / rAF 기반 렌더링과 Worker 분석 흐름 보존. UI 리팩터링으로 추론 사이클을 방해하지 않는다. 닫힌 진단 패널은 값만 갱신하고 DOM 전체 재생성하지 않도록 개선 검토.
- 화면 읽기: 매 박의 동적 숫자는 전부 강제 낭독하지 않고 정렬/오류/전환 등 의미 있는 상태를 적절히 전달. 화면 확대 200% 및 400%의 reflow, 포커스 표시, sheet/dialog 닫기 및 포커스 복귀 점검.
- 작은 모바일 320/375/390/430px, 짧은 세로/가로, 태블릿 768, PC 1024/1440. 주요 버튼이 가려지는 sticky UI 금지.
- 오디오 입력 권한은 사용자 액션 시에만 요청. 기본 POC는 기기 안에서 분석하고 저장·전송하지 않음. 상태에 따라 입력 활성/정지 명확히 보여준다.
- 기술적 오류는 요약 및 복구 버튼으로 제공하며 상세 메시지에는 민감 데이터가 불필요하게 표시되지 않도록 한다.
- WebGPU/CPU, 마이크 장치 전환·연결 해제·무음, 창 비가시/복귀, wake lock 해제 테스트.
- 임의의 BPM 신뢰도 수치, 자동 곡 인식, 자동 코러스 판정, 진동/음성의 존재를 시각상 암시하지 않는다.

## 8. 실행 계획 및 검증

| PR | 순서/범위 | 완료 기준 |
|---|---|---|
| 1 / P0 | 현재 POC 상태·화면의 베이스라인 스크린샷과 시나리오 확보, locale-neutral form + ko/en 사전 | 기존 합성 엔진 테스트 회귀 0, locale 키 누락 0. 진행 중 언어 바꿔도 engine restart 0 |
| 2 / P0 | Rhythm Rail UI 교체(HTML/CSS/렌더와 DOM ID 호환), 기본 화면 및 구조/보정 시트 | 320–1440px, 기본 상태별 시각 테스트, 중요한 조작 유지, 첫 박 pointerdown 단일 호출 |
| 3 / P0 | 상태/권한/진단/오류·응답성/접근성 | 권한 거부·무음·오류 복구 모두 접근 가능, WCAG AA 기준 대비/리플로우 점검 및 실기기 확인 |
| 4 / P1 | ko/en 실제 댄서 대상 테스트·반복. ja/vi 수요 및 번역 검수 후 확장 | 사용성 통과와 언어/레일의 이해도 검증. 다국어 UI 전수 QA |
| 5 / P1~MVP | 집중 보기/8카운트/음성/이어폰 지연 등 독립 설계 | 기존 엔진 신뢰성 검증·기능별 수요 우선. POC UI 검증과 분리 |

### 8.1 사용성 테스트

최소 5~8명(스윙/블루스 댄서 중심, 처음 사용하는 사람 포함). 현재 POC vs v2를 참가자별 순서를 교차하여 비교. 실기기/음원 안전하게 사용자 제공 파일 또는 승인된 테스트 소스로 실행한다. 합성 테스트 결과와 실제 소셜 환경 결과는 따로 기록.

과제:
1. 시작 버튼을 찾고 마이크 권한을 허용하여 카운트를 시작.
2. 음악의 1에서 방향/마디 정렬, 의도적인 1↔3 오류 후 수정.
3. 7마디/3박과 7마디/1박 화면을 보고 마디·박·현재 카운트를 구별.
4. 8마디 프레이즈/AABA/12마디/계속 세기를 바꾸고 현재 구간과 다음 전환을 설명.
5. 첫 박 미확정, 구조 미정렬, 무음, 권한 거부 상태에서 다음 행동을 설명.
6. 미세 보정, 입력, 진단을 찾고 언어를 세션 중 바꾼다.
7. 1m 거리(환경 조도 기록), 작은 폰/큰 태블릿에서 한눈에 읽히는지 확인.

지표(초기 가설, 실측 아님):
- 주요 시작/정지 발견율 ≥90%, 첫 박 보정 성공률 ≥85%, 다음 전환·마디/박 구별 정답 ≥90%.
- 첫 화면 내 핵심 행동에 필요한 탭 1회. 미세 조작 2단계 이내, 진단 2단계 이내.
- 기본 화면에서 진단/미세 보정 컨트롤 펼침 기본 0개. v1 대비 사용자에게 보이는 관리성 문구의 수와 평균 길이 최소 40% 축소 목표(동일 상태로 측정; 위험 메시지는 제외).
- 모바일 가로 overflow 0px, 버튼 clipping 0건, 키 누락 0건, 비치명적 대비 미달도 수정.
- 실제 오디오 UI 반응/추론 성능: 기존 합성 POC 시작 약 5~6초(저장소 기록)를 비교 기준으로 사용. 실기기/실제 곡은 별도 최초 기준 확보; 언어/설정 열기 후 회귀 없음을 확인.
- 시각 정보와 실제 박 일치 여부, 전환 직전 남은 마디의 일관성; 음악 없이 시뮬레이션한 화면 테스트는 엔진 정확도를 증명하지 않음.

### 8.2 회귀 체크리스트

- [ ] 실제 브라우저 로딩 → 권한 처리 → 마이크 입력 → 분석 → 정지/재시작.
- [ ] barCount 고유 1234/2234/... 표기, 1–4 레일, 4/8/16/12 및 AABA 구조, 구조 없음.
- [ ] 첫 박·구조 시작 점 찍기, AABA A1/A2/B/A3, ±1/1↔3/½/×2/÷2/Auto.
- [ ] 미확정/미정렬 전환 미표시, 2마디 및 마지막 마디의 상태 표시.
- [ ] 다국어 동적 상태·오류·옵션·접근성 이름·복수형, 재접속/새로고침.
- [ ] Android Chrome, desktop Chrome/Edge, 가능한 iOS Safari.
- [ ] UI 320px→1440px, 세로/가로·확대·고대비·감속 모션·키보드 포커스.
- [ ] 마이크/이어폰 연결·해제, 장치 선택, CPU/GPU, 조용한 구간, 분석 오류.
- [ ] 기존 `poc/test/` 합성 테스트 통과. 실제 곡/마이크 포함 엔진 검증 별도.
- [ ] 화면을 읽는 것보다 음악/춤에 집중되는지 실제 사용자 관찰.

## 9. 참고 출처 (접근일 2026-12-30)

- [S1] [DanceCount Google Play](https://play.google.com/store/apps/details?id=org.dancecount.app), 공개 스크린샷 1–5 직접 관찰.
- [S2] [ABCDancer live count 웹](https://abcdancer.com/tools/salsa-bachata-counts), [공식 iPhone 카운트 화면](https://abcdancer.com/images/learn/count_phone.webp).
- [S3] [Dancetime 공식 페이지](https://dancetimeapp.com/), [Count mode 스크린샷](https://dancetimeapp.com/screens/en/count.webp).
- [S4] [SienteRitmo 공식 페이지](https://toneseed.app/sienteritmo), Song mode 공식 이미지 및 설명.
- [S5] [8 Count AI App Store](https://apps.apple.com/us/app/8-count-ai-dance-beat-counter/id6805410108).
- [S6] [8 Count Studio App Store](https://apps.apple.com/us/app/8-count-studio/id6821058240).
- [S7] [Counts App Store](https://apps.apple.com/us/app/counts-dance-practice-mirror/id6823274336).
- [S8] [liveBPM Google Play](https://play.google.com/store/apps/details?id=com.DanielBach.liveBPM), [사용자 화면 자료](https://www.talkbass.com/threads/tap-tempo-visual-metronome.1394610/).
- [S9] [Soundbrenner 제품 페이지](https://www.soundbrenner.com/pages/the-metronome-app), [공식 매뉴얼](https://www.soundbrenner.com/pages/manual-the-metronome-app).
- [S10] [Pro Metronome 공식](https://eumlab.com/pro-metronome/), [App Store](https://apps.apple.com/kr/app/pro-metronome-%ED%94%84%EB%A1%9C-%EB%A9%94%ED%8A%B8%EB%A1%9C%EB%86%88/id477960671).
- [S11] [rekordbox 기능 설명](https://rekordbox.com/en/feature/overview/), [Phrase analysis 공식 화면](https://cdn.rekordbox.com/home-2022/v10/img/2022/feature/overview/thumb_keyanalysis.png).
- [S12] [Metronome Beats 공식](https://stonekick.com/metronome.html).
- 기존 코드: [index.html](https://github.com/hobbiespark/barCount/blob/main/poc/index.html), [styles.css](https://github.com/hobbiespark/barCount/blob/main/poc/styles.css), [main.js](https://github.com/hobbiespark/barCount/blob/main/poc/src/ui/main.js), [form.js](https://github.com/hobbiespark/barCount/blob/main/poc/src/engine/form.js), [종합 정리](https://github.com/hobbiespark/barCount/blob/main/docs/summary.md).
- 접근성 기준: [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [getUserMedia](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

## 10. 명시적 미결정/제약

- Stage Dark 팔레트, 기본 큰 단일 카운트, 언어 출시 순서, 수동 구조 선택과 집중 모드의 P1 유보는 제안 선택이며 사용자 검토 필요.
- 각 앱을 실제 설치해 성능 평가한 것은 아님. 공식/스토어 설명의 기능은 제조사 설명이며 정확도는 별도 실험 필요.
- 후속 미리보기는 UI 검토용으로 설계하고, 실제 오디오 재생·마이크 수음·beat 모델 연결 없이 언어 전환, 가상 카운트/보정, 구조 선택 UX부터 검증한다.
- 이번 문서 PR은 설계 기준만 반영한다. 이후 별도 구현 PR로 기존 엔진에 연결하고 리팩터링·실제 회귀 검증할 것.


## 구현 후 근거 감사 (2026-12-30)

[구현 및 근거 감사](ui-ux-implementation.md)를 기준으로 첫 박 보정과 구조 정렬을 분리한다. 파일 기반 분석 제품에서는 구간 시각화만 차용하며 실시간 구조 자동 인식의 근거로 사용하지 않는다. 2마디 앞 경고와 색상은 사용자 검증이 필요한 제품 가설이다. 구조/박/템포 보정 후에는 구조 정렬을 다시 요청하고, 미정렬 UI에는 전환을 표시하지 않는다.
