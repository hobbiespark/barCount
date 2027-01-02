# Precision music-structure auto-detection strategy v2 / 정밀 음악구조 자동 감지 전략 v2

- Date / 날짜: 2027-01-02 (KST)
- Target / 대상: [hobbiespark/barCount](https://github.com/hobbiespark/barCount), POC web page (`poc/`)
- Status / 상태: 설계안 v2. 이 문서는 앞선 [프레이즈·송폼 감지와 시작 탭 보상 전략(2026-12-31)](phrase-form-detection-and-reset-compensation-strategy-2026-12-31.md)의 구조 감지 부분(§2, §5의 P2·P3)을 더 정밀한 이론·문헌·오픈소스 근거로 확장해 대체한다. 같은 PR에서 기본 구조 선택값을 `8마디 프레이즈`에서 `자동 감지`(`auto`)로 바꾸고 버전을 `000.002.001`로 올린다.
- Related / 관련 문서: [project summary](summary.md), [phrase/form detection and tap compensation strategy (v1)](phrase-form-detection-and-reset-compensation-strategy-2026-12-31.md), [adaptive tracing](adaptive-tracing.md), [UI strategy v2](ui-ux-strategy-v2.md), [UI benchmark and implementation](ui-ux-implementation.md)
- 작성: Pickle (에밀리) · 2027-01-02 KST. 모든 출처 URL·저자·연도·라이선스는 2027-01-02 KST에 직접 확인했다. 확인한 사실과 추정을 구분해 적었다.
- 공개 문서 원칙: 이 저장소는 공개다. 비공개 전략, 가격, 매출, 개인정보, 내부 모델명·공급사명은 적지 않는다. 소리는 기기 안에서만 처리하고, 자동 결과는 후보이며 사용자가 고칠 수 있어야 한다(`AGENTS.md`).

---

## 1. 요약 / Executive summary

사용자 지시(2027-01-02): *"바카운트 전략 더 정밀화 이론. 인트로, 코러스, 싸비, 등등으로 음악 이론, 실연주 논문 등 활용 가능한 오픈소스 등 더 전문적인 자료 검색 후 전략 적용. 기존 선택을 자동 감지로."*

이 문서가 정하는 것:

1. **통합 라벨 체계**: 재즈·스윙·블루스의 *cycle(재즈의 코러스 = 송폼 한 바퀴)*, *head*, *AABA/ABAC/12-bar blues*, *solo chorus*, *trading fours*, *shout chorus*, *tag*, *vamp*, *turnaround*, *rubato intro*와 팝·가요·K-pop의 *intro·verse·pre-chorus·chorus(싸비)·post-chorus·bridge·outro*를 한 계층으로 묶는다. 재즈의 "chorus"와 팝의 "chorus(싸비)"가 정반대 길이를 뜻하는 충돌을 라벨 이름부터 분리한다(§2.1).
2. **2단 구조 파이프라인**: (A) 마이크에서 바로 도는 **저지연 인과 추정**(마디 단위, 과거만 봄)과 (B) 최근 창을 다시 계산하는 **지연 블록 재추정**(16~32마디 창, 4~8마디마다)으로 나눈다. 추정은 사용자가 수락하기 전에는 카운트를 옮기지 않고, 약한 근거는 표시하지 않는다.
3. **근거 있는 기능량**: 기존 크로마·3대역 에너지·피치에 베이스 크로마, MFCC/대역 비, 스펙트럴 플럭스·온셋 밀도, 저역 비(low-band ratio), 박 악센트, 템포·박 신뢰도, 조(transposition) 프로파일을 더하고, 마디 자기유사도 행렬(SSM)에 Foote 체커보드 새로움(너비 4~8마디)과 라플라시안 스펙트럴 클러스터링(오프라인 재추정)을 적용한다.
4. **실연주 대응**: 루바토/자유 인트로, 템포 드리프트, 스톱타임·브레이크, 트레이딩 4·8, 태그/뱀프/페이드아웃, 애드리브·변주에서 구조 제안을 멈추거나 다른 상태로 표시하는 폴백 규칙.
5. **오픈소스 선택**: 지금 탑재된 Beat This! small(ONNX, MIT)은 유지한다. 다음 후보는 **Beat This! Live(ISMIR 2026, MIT, 코드·가중치 모두)**이며, 브라우저 탑재는 스트리밍 상태 캐시·ONNX 변환 작업이 필요해 P6으로 둔다. **essentia.js(AGPL-3.0)는 배포 페이지에 넣지 않고**, madmom 모델(CC BY-NC-SA 4.0)은 비상업 제한 때문에 탑재하지 않는다. 오프라인 검증·교사(teacher)·평가에는 `allin1`(MIT), `msaf`(MIT), `librosa`(ISC), `beat_this`(MIT), `mir_eval`(MIT)을 쓴다.
6. **정량 평가**: `mir_eval`의 경계 검출(HR@0.5s·HR@3s, P/R/F, 중앙 편차), 구조 묶음(PWF, NCE), 박·다운비트(F1@70ms, CMLt, AMLt), 라벨 정확도를 로컬 20곡과 공개 주석 데이터셋(주석만 저장소 밖 관리)으로 잰다.
7. **기본값 변경(이 PR)**: 새 방문은 `자동 감지`로 시작한다. 기존 수동 선택은 방문 중 유지되며(언어 변경 포함), 저장된 선택값은 원래 없으므로 마이그레이션할 값이 없다. 자동 찾기는 여전히 **제안만** 하고 수락 전에는 현재 구조(8마디 프레이즈)를 유지한다.

---

## 2. 이론 체계 / Theory framework

### 2.1 통합 라벨 계층 — jazz cycle과 pop chorus(싸비) 분리 / Unified label hierarchy

같은 영어 단어가 두 전통에서 다른 길이를 뜻한다.

- **재즈의 chorus / cycle**: 송폼 한 바퀴(32마디 AABA 또는 12마디 블루스)을 끝까지 도는 단위. 즉흥 연주자는 "one chorus"를 돌고 다른 사람에게 넘긴다. 현재 `FORMS.aaba`·`FORMS.blues12`의 `unit: "chorus"`가 이 뜻이다.
- **팝·가요의 chorus(싸비)**: 노래의 후렴이자 가장 인상적인 훅 구간. "사비(サビ)"는 일본 대중음악 용어로 곡의 대비되는 고조 부분, 곡의 가장 인상적인 부분을 뜻하며 국내 현장에서는 후렴구와 같은 뜻으로 쓴다. 다만 "싸비"는 일본어 유래 은어로 쓰지 말자는 현장 의견도 있어 화면 표기는 ** chorus / 후렴(싸비)**처럼 병기하고, 내부 라벨 키는 `chorus`로 둔다.

그래서 v2는 내부 키를 다음처럼 나눈다. 화면 문구는 한국어·영어 i18n 키로 따로 둔다.

| 계층/키 | 재즈·스윙·블루스 뜻 | 팝·가요·K-pop 뜻 | 전형 길이(4/4) | 판단 단서 | barCount 표시 |
| --- | --- | --- | --- | --- | --- |
| `count_in` | 드럼 카운트인, 스톱타임 인트로 | 카운트인 | 1~2마디 | 박만 들리고 화성 없음 | 박 카운트만, 구조 아님 |
| `intro` | 루바토/뱀프/마지막 4마디 인용 인트로 | 전주(인트로) | 2~8마디 | 낮은 에너지, 신규 화성, 반복 뱀프, 템포 불안정 가능 | 프레이즈 예고 없음 |
| `head` / `verse` | head(주제, 테마) 제시 | verse(벌스, 1절·2절) | 8~16마디(프레이즈 8마디) | 가사·멜로디 변화, 화성 닫힘/열림 | 프레이즈/구간 표시 |
| `pre_chorus` | (보통 없음, 브릿지로 흡수) | pre-chorus(프리코러스) | 2~8마디 | 에너지·화성 리듬 가속, 열린 화성 | 다음 후렴까지 남은 마디 강조 |
| `chorus` | (팝의 후렴; 재즈에서는 cycle을 뜻하므로 `cycle`로 표기) | chorus(후렴·싸비·훅) | 8~16마디 | 반복되는 훅, 밀도·음역 상승, 제목 가사 | `chorus` |
| `post_chorus` | — | post-chorus(포스트코러스, 훅 반복) | 2~8마디 | 코러스 뒤 반복 후크, 가사 단편 | `post_chorus` |
| `bridge` | B 구간(릴리스, 미들 에이트) | 브릿지(대사비) | 4~8마디(재즈 AABA B는 8마디) | A와 다른 화성·음색 대비, 마지막 A/C 앞 | `B` 또는 `bridge` |
| `cycle` (jazz chorus) | 송폼 한 바퀴(AABA 32마디, 블루스 12마디) | 보통 없음 | 12·32마디 | 반복 주기 자기상관 lag 12/32 | 현재 `unit: "chorus"` 유지, 문서에서는 cycle |
| `solo_chorus` | 즉흥 솔로가 한 바퀴(또는 여러 바퀴) 도는 구간 | (간주·악기 솔로) | 12·32마디 배수 | head 멜로디의 크로마 패턴이 사라지고 화성 순환만 반복 | "솔로" 상태, 구간 지도 |
| `trading` | 트레이딩 4·8(4마디 또는 8마디 교대) | 랩 교대 | 4·8마디 주기 | 4마디마다 악센트·음색 교체, 주기 4 | `trading4`/`trading8` |
| `shout_chorus` | 빅밴드 쇼트 코러스(솔로 뒤 전 밴드 합주 절정) | (마지막 코러스 강화) | 한 cycle | 밀도·음량·고역 급증, 새로움 피크 | `shout` |
| `break` / `stop_time` | 스톱타임 브레이크, 2·4마디 무반주 | 브레이크(댄스 브레이크) | 1~4마디 | 저역·온셋이 급감 뒤 복귀 | 경계 단서 |
| `turnaround` | 블루스·리듬 체인지의 마지막 2마디(V→I) | (없음) | 2마디(블루스 9~12마디 일부) | 도미넌트로 돌아가는 화성 | blues12 안에서 표시 |
| `interlude` | 인터루드(밴드 브레이크, 뱀프) | 간주(인터루드) | 2~8마디 | 벌스·코러스 사이, 반복 리프 | `interlude` |
| `tag` | 태그(곡 끝의 2마디/4마디 반복 연장) | 아웃트로 반복 | 2~4마디 × n | 마지막 구간 뒤 같은 화성 반복, 마침 후보 | `tag` |
| `vamp` | 뱀프(기다리는 동안 반복) | (없음) | 1~4마디 × n | 짧은 lag 반복 유사도 높음, 새로움 낮음 | "기다리는 중(vamp)" |
| `coda` / `outro` | 코다, 엔딩(마지막 코드, 페이드아웃) | 아웃트로(후주, 페이드아웃) | 4~16마디 | 마지막 코러스 뒤, 에너지 감소 또는 반복 | `outro` |
| `modulation` | 조 옮김(흔치 않음) | 전조, 마지막 코러스 반음 상승 등 | — | 크로마 히스토그램 회전(±1 등), 에너지 급증 | 배지(구조 경계 아님) |

근거: 32-bar song form(AABA)과 strophe·bridge, verse-chorus 형식의 verse·pre-chorus·chorus·post-chorus·bridge 용어는 Open Music Theory 2판(CC BY-SA 4.0)의 정의를 따른다. 재즈 용어(head, shout chorus, trading fours, rhythm changes, bridge)는 Jazzfuel 용어집과 Evan Rogers의 빅밴드 편곡 글, Armon.ai의 head–solos–head 정리에서 확인했다. "싸비/사비"는 일본어 위키백과 サビ 항목의 번역·소개 글과 국내 현장 설명에서 확인했다(§9 [T1]–[T6]). 기능 라벨을 7개(intro·verse·chorus·bridge·inst·outro·silence)로 통일한 선행 연구는 Wang, Hung & Smith(ICASSP 2022)이며, 이들은 pre-chorus를 verse로 합쳤다. v2는 pre-chorus를 별도 키로 두되, 학습·평가 데이터에서는 verse로 합쳐 비교한다(선행 연구와 비교 가능하게).

### 2.2 송폼 템플릿과 마디 산술 / Form templates and bar arithmetic

| 송폼 | 구조(마디) | 합계 | 단서 | 현재 코드 |
| --- | --- | --- | --- | --- |
| 32-bar AABA | A1 8 · A2 8 · B 8 · A3 8 | 32 | A 블록 화성 유사(0/8/24 비교), B 대비 | 있음(`FORMS.aaba`, `findAaba`) |
| ABAC | A 16 · B 8 · A 16 · C 8 등 4마디 단위 조합 | 32 | 반복 주기 32 + 4구간 군집 | 일부(`findLearnedForm`) |
| 12-bar blues | I(1~4) IV(5~6) I(7~8) V–IV(9~10) I–V turnaround(11~12) | 12 | 토닉 5음·서브도미넌트 2음 군집, 12마디 반복, 9~12 턴어라운드 | 있음(`FORMS.blues12`, `findBlues`) |
| rhythm changes | A1 8 · A2 8 · B 8 · A3 8 (B는 도미넌트 순환) | 32 | AABA와 같은 골격, B 화성 차이로 구분 | AABA 템플릿으로 흡수 가능 |
| verse–chorus | V–P–C(–Z) 반복, 가끔 B–C | 가변(보통 4·8·16마디) | 반복 길이 자기상관(8·16·20 등) | 일부(`findLearnedForm`, 12~48마디) |
| blues/boogie 8-bar phrase | 4×8카운트 | 8 | 8마디 반복 | 있음(`FORMS.phrase8`) |
| 16-bar phrase(팝 벌스 연장 등) | 4×4마디 | 16 | lag 16 반복 | `FORMS.phrase16`(수동), 자동 후보에는 없음 |

v2 자동 후보 길이는 `[4, 8, 12, 16, 20, 24, 32, 36, 40, 44, 48]`(현재 `LEARNED_LENGTHS`에 4·8을 명시 후보로 더함)로 두고, AABA는 `findAaba`, 블루스는 `findBlues`, 그 밖은 `findLearnedForm`(4마디 또는 8마디 군집으로 A/B/C 이름을 붙임)이 맡는 현재 구조를 그대로 확장한다.

### 2.3 댄스 8카운트 매핑 / Dance 8-count mapping

린디합·발보아의 8카운트(8-beat basic)는 4/4 두 마디(8박)다(기존 [종합 정리 §3](summary.md)의 린디합 110~190 BPM·8마디 또는 32마디 AABA, 발보아 140~270 BPM 정리와 같은 전제).

| 층 | 길이 | `barCount` 표기 | 비고 |
| --- | --- | --- | --- |
| beat | 1박 | `countAt().beat` (1~4) | `1=5` 표시 |
| bar | 4박 | `countAt().bar` | `barStart` |
| 8-count | 2마디 = 8박 | `danceCount({bar,beat})` 1~8 | `mod(bar,2)*4+beat` |
| phrase | 4×8카운트 = 8마디(블루스는 12마디) | `FORMS.phrase8` / `phrase12` / `blues12` | 8카운트 4개마다 프레이즈 |
| cycle / section set | 32마디 AABA = 16×8카운트, 12마디 블루스 = 6×8카운트 | `FORMS.aaba`, `FORMS.blues12` | 재즈 chorus(cycle) |
| song | cycle의 열거(예: intro–AABA–AABA–solo×2–head out–tag) | 송폼 라벨 열 | §2.1 라벨 |

모든 구조 경계는 1박(다운비트)이자 8카운트의 시작(짝수 마디)에 맞춘다. 기존 규칙(마디·8카운트 중간에서 숫자가 바뀌지 않음)을 그대로 지킨다.

### 2.4 실연주에서 템플릿을 깨는 현상 / Performance phenomena that break the template

| 현상 | 음악적 예 | 관찰되는 신호 | v2 폴백 |
| --- | --- | --- | --- |
| 루바토/자유 인트로 | 피아노 솔로 인트로, 발라드 전주 | 박 신뢰도 하락, 주기 분산 증가, 온셋 밀도 낮음 | `free` 상태: 구조 제안 중지, "박자 자유" 표시 |
| 템포 드리프트 | 라이브 빅밴드, 스윙 밴드의 점진적 빨라짐 | `BEAT` 추정 주기 추세 변화 | 시계는 추적기(§5.1)가 계속 보정, 구조는 안정 뒤 재개 |
| 스톱타임·브레이크 | 2·4마디 무반주 브레이크, 댄스 브레이크 | 저역 에너지 비 < 0.6, 온셋 밀도 일시 0 | 경계 단서로만 사용, 템포 오류로 보지 않음 |
| 트레이딩 4·8 | 솔로이스트와 드러머 4마디 교대 | 4마디마다 음색·악센트 교체 | `trading` 라벨, 프레이즈 경계로 오인하지 않음 |
| 태그/엔딩 반복 | 곡 끝 2·4마디 반복, ritardando | 같은 화성 반복, 마침 패턴 | `tag` 표시, cycle을 더 넘기지 않음 |
| 뱀프 | DJ가 리듬 섹션을 늘림, "기다려 주세요" 뱀프 | 짧은 lag(1~4마디) 높은 유사도, 새로움 낮음 | `vamp` 표시, 새 구간 제안 없음 |
| 애드리브·변주 | 가창 애드리브, 솔로 변주 | 화성 유사도 유지, 음색·음량 변화 | `PROFILES.live`(화성 0.95)로 완화, 라이브 모드 |
| 변박·3/4 | 왈츠, 6/8 블루스 | 다운비트 주기 3·6 | 현재는 4/4만 셈. "박자 미지원" 안내 |
| 전조 | 마지막 코러스 반음 상승 | 크로마 회전, 에너지 상승 | `modulation` 배지, 구조는 계속 |

---

## 3. 문헌·데이터·지표 근거 / Research evidence

### 3.1 대표 논문 (2027-01-02 확인)

| ID | 논문(저자·연도·학회) | 핵심 기법 | barCount에 주는 것 | 한계·적용 시 주의 |
| --- | --- | --- | --- | --- |
| [P1] | J. Foote, *Automatic audio segmentation using a measure of audio novelty*, IEEE ICME 2000, pp. 452–455 ([IEEE](https://ieeexplore.ieee.org/document/869637/), [PDF](https://ccrma.stanford.edu/workshops/mir2009/references/Foote_00.pdf)) | 자기유사도 행렬(SSM)에 체커보드 커널을 상관해 새로움 곡선을 얻음. 커널 너비가 분석 스케일을 결정(작게=음·구, 크게=프레이즈·구간). 학습 데이터 불필요 | 마디 SSM + 체커보드(너비 4~8마디)로 구간 경계 후보를 찾는 기본 도구. 현재 코드의 `boundaryPhase`를 새로움 함수로 발전 | 구간에 이름(A/B/verse/chorus)을 붙이지 못함. 같은 화성을 오래 반복하면 피크가 약함 |
| [P2] | J. Paulus, M. Müller, A. Klapuri, *Audio-based Music Structure Analysis* (state-of-the-art report), ISMIR 2010, pp. 625–636 ([PDF](https://www.audiolabs-erlangen.de/media/pages/fau/professor/mueller/publications/488597e627-1275083098/2010_PaulusMuellerKlapuri_STAR-MusicStructure_ISMIR.pdf)) | 반복 기반·새로움 기반·동질성 기반의 3계열 정리. 여러 특징(멜로디·화성·리듬·음색) 결합 필요 | 기능량을 화성 하나로만 보지 않고 대역 에너지·플럭스·저역 비를 함께 쓰는 근거. 계층적(hierarchical) 구조 서술 | MIREX 2009/2010 F-measure가 50~60%대에 머묾. 기준 정답의 주관성·데이터 부족이 핵심 문제 |
| [P3] | B. McFee, D. P. W. Ellis, *Analyzing Song Structure with Spectral Clustering*, ISMIR 2014, pp. 405–410 ([PDF](https://archives.ismir.net/ismir2014/paper/000319.pdf)) | 반복 행렬(대각선 다수결 필터) + 순차 연결을 그래프로 만들고 정규화 라플라시안의 고유벡터로 클러스터링. 반복에는 화성(장거리), 국소 일관성에는 음색(단거리) 특징을 쓰고 가중 µ로 결합 | 오프라인 블록 재추정에서 구간 묶음(A1/A2/B)과 다단계 분할에 채택. SALAMI 735곡으로 평가 | 고유분해가 무거워 브라우저 실시간(마디당 < 5 ms)에는 부적합. 오프라인 판정·교사용 |
| [P4] | O. Nieto, J. P. Bello, *Systematic Exploration of Computational Music Structure Research*, ISMIR 2016 ([PDF](https://archives.ismir.net/ismir2016/paper/000043.pdf)); MSAF([GitHub](https://github.com/urinieto/msaf), MIT) | 경계 7종·묶음 5종 알고리즘을 한 프레임워크로 비교. HR@3·HR@0.5, 중앙 편차, PWF(쌍별 프레임 클러스터링 F), NCE 지표. 주석자 간 차이 정량화 | 평가 프로토콜과 기준 구현(§7). 여러 주석자가 필요하다는 결론 → 로컬 평가셋도 가능하면 2인 이상 주석 | Python 오프라인. 실시간용이 아님 |
| [P5] | J.-C. Wang, Y.-N. Hung, J. B. L. Smith, *To Catch a Chorus, Verse, Intro, or Anything Else: Analyzing a Song with Structural Functions*, ICASSP 2022 ([DOI](https://doi.org/10.1109/ICASSP43922.2022.9747252), [arXiv:2205.14700](https://arxiv.org/abs/2205.14700)) | 기능 라벨 7종(intro·verse·chorus·bridge·inst·outro·silence) 분류, SpecTNT, chorus 탐지. Harmonix·SALAMI-pop·RWC-Pop·Isophonics로 교차 평가. "이름 체계가 데이터셋마다 다르다"고 지적 | 라벨 어휘 통일(§2.1)과 pre-chorus→verse 매핑의 근거. 실시간 MSA는 향후 과제라고 명시 | 기능 라벨은 곡 전체 문맥을 보는 오프라인 모델. 7종에 pre-chorus·post-chorus·tag·trading 없음 |
| [P6] | T. Kim, J. Nam, *All-in-One Metrical and Functional Structure Analysis with Neighborhood Attentions on Demixed Audio*, WASPAA 2023 ([arXiv:2307.16425](https://arxiv.org/abs/2307.16425), [DOI](https://doi.org/10.1109/WASPAA58266.2023.10248148)) | 박·다운비트·구간 경계·기능 라벨을 한 모델로. 소스 분리 스펙트로그램 입력, dilated neighborhood attention(수용 범위 약 41·82초). 300K 파라미터. Harmonix 8-fold: beat F1 .958, downbeat .915, HR.5F .660, PWF .738, Sf .769 | 오프라인 교사(teacher)·상한선 참고. 기능 라벨 라벨링 규칙 | 소스 분리(Demucs)·NATTEN·madmom 등 무거운 의존성, PyTorch. 브라우저 실시간 불가. 실제 속도: RTX 4090에서 33분(10곡) 73초(약 27배속) |
| [P7] | F. Foscarin, J. Schlüter, G. Widmer, *Beat This! Accurate Beat Tracking Without DBN Postprocessing*, ISMIR 2024, pp. 962–969 ([arXiv:2407.21658](https://arxiv.org/abs/2407.21658), [PDF](https://archives.ismir.net/ismir2024/paper/000107.pdf)); [CPJKU/beat_this](https://github.com/CPJKU/beat_this) (MIT) | DBN 없이 다중 데이터셋으로 학습. 8-fold CV에서 Harmonix beat 95.8/downbeat 90.7, RWC Jazz 83.3/80.7, RWC Pop 96.1/93.7. GTZAN 테스트 beat 89.1/downbeat 78.3. 작은 모델(hidden 128, 약 2M 파라미터)도 높은 F1. CMLt/AMLt는 DBN보다 낮음 | 현재 barCount의 `small0`(약 8.1 MB, ONNX 9.0 MB) 모델이 바로 이것. 자유 템포·변박에 강함 | 오프라인(비인과) 모델, 30초 블록 추론. 다운비트 F1은 팝에서 ~90%, 재즈는 더 낮음 |
| [P8] | B. Juhász, G. Widmer, J. Schlüter, *Beat This! Live – Online Beat and Downbeat Tracking by Predicting the Future*, ISMIR 2026 ([프로그램](https://ismir2026program.ismir.net/poster_187.html), [PDF](https://archives.ismir.net/ismir2026/paper/000053.pdf)); [CPJKU/beat_this_live](https://github.com/CPJKU/beat_this_live) (MIT, 코드·가중치) | 인과 합성곱·인과 self-attention·슬라이딩 창 attention으로 스트리밍. 라벨을 몇 프레임 앞당겨 학습해 미래를 약간 "예측", Shifted Causal Local Max(SCLM) 피크 선택. GTZAN에서 beat F1 86.7(BeatNet+ 80.6), downbeat 74.1(56.5) | **다음 온디바이스 추적기 후보**. 지금의 0.5초 간격·추론 지연(170 ms GPU/470 ms CPU)을 낮출 수 있음 | 실제 실시간 구현은 프레임 단위 상태 캐시·컴파일 언어가 필요하다고 논문이 명시. ONNX 변환·검증 작업 필요(P6). 중심 STFT로 약 23 ms 내재 지연 |
| [P9] | M. Heydari, F. Cwitkowitz, Z. Duan, *BeatNet: CRNN and Particle Filtering for Online Joint Beat, Downbeat and Meter Tracking*, ISMIR 2021, pp. 270–277 ([arXiv:2108.03576](https://arxiv.org/abs/2108.03576)); [mjhydri/BeatNet](https://github.com/mjhydri/BeatNet) (CC BY 4.0) | 인과 CRNN + 2단 파티클 필터. GTZAN beat F1 75.44/downbeat 46.49(70 ms), 지연 약 20 ms. 박자표를 미리 주지 않아도 미터 추정 | 낮은 지연·낮은 연산(BeatNet+ RTF 0.08)의 온라인 기준선 | 정확도가 오프라인·Beat This! Live보다 낮고 파티클 필터 연산. BeatNet+ 논문(TISMIR 2024, [DOI 10.5334/tismir.198](https://transactions.ismir.net/articles/10.5334/tismir.198))에서 beat 80.62/downbeat 56.51로 개선 |
| [P10] | X. Liu 외, *LC-Beating: An Online System for Beat and Downbeat Tracking using Latency-Controlled Mechanism*, IEEE 2023 ([IEEE Xplore](https://ieeexplore.ieee.org/document/10219926/)) | 지연 제어(latency-controlled) TCN으로 온라인 박·다운비트, 오프라인 모델에 근접 | 지연과 정확도 맞바꿈 설계의 참고(추론 예산 산정) | 공개 코드·가중치 확인 안 됨 |
| [P11] | A. Pires, M. Queiroz, *Real-time Unsupervised Music Structural Segmentation Using Dynamic Descriptors*, SMC 2011 ([PDF](http://smc.afim-asso.org/smc11/papers/smc2011_144.pdf)) | 실시간 비지도 구조 분할(적응적 HMM, 과거 재평가) | 초기 온라인 MSA 선례. "지난 구간을 다시 평가"하는 v2의 지연 블록 재추정과 같은 발상 | MFCC만 사용, 구간 이름 없음, 정확도 한계 |

MIR·실시간 연구의 공통 결론: (1) 구조는 주관적이며 다중 주석·다중 지표가 필요하고, (2) 화성·음색·리듬을 함께 봐야 하며, (3) 좋은 라벨(chorus/verse) 모델은 모두 오프라인이고 전체 곡 문맥이 필요하며, (4) 온라인 박·다운비트는 2024~2026년에 크게 좋아졌지만(Beat This! Live) 여전히 오프라인 정확도에는 못 미친다. v2의 2단 구조(§5)는 이 결론을 그대로 반영한다.

### 3.2 공개 데이터셋 (2027-01-02 확인)

| ID | 데이터셋 | 내용·규모 | 라이선스·접근 | barCount 활용 | 주의 |
| --- | --- | --- | --- | --- | --- |
| [D1] | **SALAMI** — [DDMAL/salami-data-public](https://github.com/DDMAL/salami-data-public), Smith et al., ISMIR 2011 | 약 1,359곡의 구조 주석(계층: 대/소문자 그룹, 기능 라벨), 곡당 1~2명 주석자, 메타데이터 | 주석 **CC0**(퍼블릭 도메인). 오디오 없음(Internet Archive 등에서 별도 취득) | 여러 주석자 간 합의도, 구조 평가의 표준 참조. 기능 라벨 통일 규칙([P5]) | 곡별 오디오 저작권은 별개. 라벨 표기가 지저분함("no_function" 등) |
| [D2] | **Harmonix Set** — [urinieto/harmonixset](https://github.com/urinieto/harmonixset), Nieto et al., ISMIR 2019 | 서양 대중음악 912곡의 beat·downbeat·functional segment 주석(JAMS·텍스트), BPM·박자·장르 메타데이터 | 논문·저장소가 주석을 **CC BY 4.0**으로 배포(저장소 코드 MIT). 오디오 없음(YouTube 링크는 연구 목적) | 기능 라벨(intro/verse/chorus/bridge/outro)과 다운비트 평가의 사실상 표준. Beat This!·All-In-One의 학습·평가 데이터 | 오디오는 포함하지 않으며 곡별 권리는 별개. 4/4 비중이 높음(댄스·EDM 편중) |
| [D3] | **Isophonics** — [isophonics.net](https://isophonics.net/content/reference-annotations.html), Mauch et al., OMRAS2 2009 | Beatles 179곡, Queen, Carole King, Zweieck, Michael Jackson 등 코드·키·구조·박 주석 | 페이지에 명시적 오픈 라이선스 없음(연구용 공유 목적 설명). 오디오는 구입 필요 | 소규모 팝/록 회귀 시험(비상업 연구) | 구조 라벨 일관성이 낮다고 페이지가 명시("use with care"). 저장소에 재배포하지 않음 |
| [D4] | **RWC Music Database (RWC 2.0)** — [rwc-music/rwc-annotations](https://github.com/rwc-music/rwc-annotations), Goto et al., ISMIR 2002/2006 | RWC-P/R/C/J/G의 beat·structure·chords·MIDI·lyrics 주석. 오디오는 RWC 2.0으로 재배포(Zenodo) | 주석 **CC BY-NC 4.0**(비상업). 오디오는 Creative Commons 재배포 | RWC-J(재즈)의 구조 주석이 귀중(재즈 50곡 규모). 비상업 연구·평가 전용 | NC 조건: 상업 배포·재판매 금지. barCount 저장소(POC, MIT)에는 파일을 넣지 않고 로컬 평가만 |
| [D5] | **Weimar Jazz Database (WJazzD) v2.1** — [Jazzomat](https://jazzomat.hfm-weimar.de/download/download.html), Pfleiderer et al. | 재즈 솔로 채보 456개. `beats` 표에 bar·beat·chord·form(A1, B2 등)·bass_pitch·chorus_id, `composition_info`에 form(AABA 등)·template | **ODbL** (Open Data Base License) | 재즈 솔로의 chorus/구간 라벨 구조 학습·검증. 4마디/8마디 프레이즈·AABA 경계 정의 확인 | 멜로디 채보·메타데이터 중심(오디오 없음). ODbL의 공유 동등 조건 주의 |
| [D6] | **iReal Pro** — [Technimo](https://store.irealpro.com/terms) | 코드 차트(리드 시트) 앱·포럼 | 독점 소프트웨어. 약관(2026-12-28 시행) §3 개인·내부 사용 한정, 재배포 금지. §4 내보낸 파일은 출처 표기 시 사용 가능하되 곡 저작권은 별도 | 열린 데이터셋이 **아님**. 코드 진행 참고는 가능하나 저장소·학습 데이터로 쓰지 않음 | 재배포·수집 금지. v2는 사용하지 않는다 |

### 3.3 지표 / Metrics (mir_eval 기준)

`mir_eval`([GitHub](https://github.com/craffel/mir_eval), MIT)은 MSAF와 Beat This! 논문이 쓰는 표준 구현이다.

| 과제 | 지표 | 정의 | 바라보는 목표 |
| --- | --- | --- | --- |
| 구간 경계 | HR@3s, HR@0.5s (P/R/F, weighted·trimmed), 중앙 편차(Dev) | 추정 경계가 참조에서 ±3 s/±0.5 s 안에 들어오면 hit. 마지막 경계 근처 제외(trim). 정밀도 가중(w) | 팝 오프라인 기준선 HR@0.5F 0.5~0.66([P5],[P6]). barCount는 마디 격자에 맞으므로 **±1마디 적중률**을 함께 보고 |
| 구조 묶음 | PWF, NCE(Sf) | 같은 구간 라벨 쌍의 정확도(PWF F), 프레임 엔트로피 기반 점수(NCE) | Harmonix에서 오프라인 최첨단 PWF 0.738, Sf 0.769([P6]) |
| 기능 라벨 | 프레임 정확도(ACC), chorus 경계 HR | intro/verse/chorus/bridge/outro 라벨 일치 | chorus/브릿지 검출 재현율·정밀도 ≥ 0.70 |
| 박·다운비트 | F1@70ms, CMLt, AMLt | 허용 오차 70 ms F1, 연속적 박 맞춤(보정 허용) | Beat This! small: Harmonix 95.8/90.7, RWC Jazz 83.3/80.7([P7]) |
| 실시간성 | 추론 지연(ms), RTF, 구조 비용(ms/마디) | 소리→결과 지연, 처리 시간/오디오 길이 | modelRun 중앙값 ≤ 500 ms(현재 목표). 구조 계산 < 5 ms/마디 |
| 자동 동작 안전 | 오탐 롤백률, 자동 전환 뒤 4마디 내 수정률, 수락률 | 텔레메트리 `barcount.form.*` 기반(옵트인) | 오탐 롤백 < 5%, 낮은 신뢰도(<0.80)에서 자동 전환 0건 |

---

## 4. 오픈소스·런타임 비교 / Open-source and runtime comparison

라이선스는 2027-01-02에 GitHub 라이선스 API와 각 저장소 LICENSE·README 원문으로 확인했다.

| 도구 | 언어/형태 | 최신·라이선스 | 실시간 브라우저 탑재 | 규모·지연 | barCount 역할 | 채택/보류/제외와 이유 |
| --- | --- | --- | --- | --- | --- | --- |
| **Beat This! small** ([CPJKU/beat_this](https://github.com/CPJKU/beat_this)) | Python 모델 → ONNX, 현재 `poc/model/beat_this_small.onnx` | 저장소 API: **MIT**. README: 코드·공개 가중치 MIT(학습 데이터 일부 저작권 제한은 사용자 판단). small 모델 각 약 8.1 MB | **탑재 중**(ONNX Runtime Web, 0.5초→0.25초 간격, 170 ms GPU/470 ms CPU, 이 저장소 진단값) | 9.0 MB ONNX. 30초 블록 오프라인 추론 | 박·다운비트 추적기 | **유지**. 저지연·고정확·MIT. 비인과라 스트리밍 최적화 여지 |
| **Beat This! Live** ([CPJKU/beat_this_live](https://github.com/CPJKU/beat_this_live)) | Python(PyTorch) 모델, 인과 스트리밍 | **MIT**(코드·가중치). ISMIR 2026 | 가능성 있음(작은 모델은 128차원). 단 프레임 단위 상태 캐시와 ONNX 변환 필요. 체크포인트는 JKU 클라우드에서 별도 배포 | 체크포인트 3종(live: dim 128, window 512, label shift −1; live_zero: window 256, shift −3, SCLM 1; live_large: dim 512) | 차세대 추적기(추론 지연 축소) | **보류(P6 후보)**. 정확도는 GTZAN beat 86.7/downbeat 74.1로 온라인 최고 수준. 변환·실시간 캐시 구현 비용과 검증 필요 |
| **BeatNet / BeatNet+** ([mjhydri/BeatNet](https://github.com/mjhydri/BeatNet)) | Python, CRNN+파티클 필터 | 저장소 **CC BY 4.0**(출처 표기). BeatNet+ TISMIR 2024 | 가능성 낮음(파티클 필터·CRNN, 웹 변환 사례 없음) | 지연 20 ms, RTF 0.08 | 온라인 기준선 | **제외**(성능 비교 참고만). Beat This! Live가 더 정확 |
| **ONNX Runtime Web** | WASM/WebGPU | npm 1.31.1 고정(`poc/tools/get_runtime.py`), **MIT** | 탑재 중 | 약 35 MB(1회 다운로드) | 모델 실행 | **유지** |
| **essentia.js** ([MTG/essentia.js](https://github.com/MTG/essentia.js)) | WebAssembly + JS | **AGPL-3.0** | 기술적으로 가능 | Savitzky·HPCP·key·onset 등 풍부 | 특징량 후보 | **제외**. AGPL은 네트워크 배포 시 전체 소스 공개·동등 라이선스 요구 → MIT 저장소·공개 페이지에 넣지 않음. 같은 기능(HPCP·MFCC·플럭스)을 자체 JS로 계산 |
| **Meyda** ([meyda/meyda](https://github.com/meyda/meyda)) | JS | **MIT**(마지막 푸시 2024-07) | 가능 | 프레임 특징(MFCC·chroma·spectral flux 등) | 특징량 후보 | **보류**. 이미 멜 프레임(50 fps, 128밴드)에서 직접 계산하므로 새 의존성 필요 없음. 유지보수 활동 약함 |
| **web-audio-beat-detector** ([chrisguttandin](https://github.com/chrisguttandin/web-audio-beat-detector)) | JS, Web Audio | **MIT** | 가능 | 경량 | 범용 박 검출 | **제외**. Beat This!보다 정확도가 낮고 다운비트·구조를 모름 |
| **All-In-One (`allin1`)** ([mir-aidj/all-in-one](https://github.com/mir-aidj/all-in-one)) | Python/PyTorch | 코드 **MIT**(© 2023 Taejun Kim). PyPI 1.1.0. NATTEN·madmom·소스 분리 필요 | 불가(실시간) | RTX 4090에서 33분(10곡) 73초 | 오프라인 교사: 기능 라벨·구간 경계 정답 생성, 비교 기준 | **오프라인 도구로 채택**. 저장소에 모델·출력 파일은 넣지 않고 로컬 평가만 |
| **MSAF (`msaf`)** ([urinieto/msaf](https://github.com/urinieto/msaf)) | Python | **MIT**, PyPI 0.3.0 | 불가 | 오프라인 | 경계·묶음 알고리즘 비교, JAMS 입출력, `mir_eval` 지표 | **오프라인 평가 도구로 채택** |
| **librosa** ([librosa/librosa](https://github.com/librosa/librosa)) | Python | **ISC**, 1.1.0 | 불가 | 오프라인 | 기준 특징(HPCP·MFCC·onset) 추출, 교차 검증 | **오프라인 도구로 채택** |
| **madmom** ([CPJKU/madmom](https://github.com/CPJKU/madmom)) | Python/Cython | 코드: BSD 3항 유사. **데이터·모델 파일: CC BY-NC-SA 4.0**(상업 사용은 별도 문의) | 불가 | 오프라인 | DBN 후처리 기준, 박 추정 비교 | **탑재 제외**. 모델 파일 비상업 제한, PyPI 최신이 Python<3.10. 비교용 오프라인만 |
| **beat_this** Python 패키지 | Python | **MIT** | 불가 | 오프라인 | 체크포인트→ONNX 변환(`poc/tools/export_model.py`), 정확도 기준 | **오프라인 도구로 채택**(이미 변환에 사용) |
| **mir_eval** ([craffel/mir_eval](https://github.com/craffel/mir_eval)) | Python | **MIT** | 불가 | 오프라인 | 모든 지표의 표준 계산 | **오프라인 평가 도구로 채택** |

정리: **페이지에 들어가는 것은 MIT뿐**(Beat This! small, ONNX Runtime Web, barCount 자체 코드). 오프라인 교사·평가는 MIT·ISC 도구만 기본으로 쓰고, 비상업 제한 데이터(RWC CC BY-NC, Isophonics, madmom 모델)는 저장소 밖 로컬에서만 사용한다.

---

## 5. 인과적 실시간 파이프라인 설계 / Causal real-time pipeline

### 5.1 두 단계 구조 / Two tiers

```
마이크 22,050 Hz
  └─ RollingSpectrogram: FFT 1024, hop 441(50 fps), 128 멜 밴드   [현재 spectrogram.js]
       ├─ (A) 박·다운비트 추적기  Beat This! small(현재) → Beat This! Live(P6)
       │      → BeatClock(적응 추적, 0.5→0.25 s) → 마디 경계(1박) [현재 clock.js]
       └─ 프레임 특징: 3대역 에너지·크로마(12)·피치(12)·플럭스 [현재 form-features.js]
              + v2: 베이스 크로마(12, <250 Hz) · MFCC/대역비 · 온셋 밀도 · 저역 비 · 템포·박 신뢰도
              → 마디 특징 링 버퍼(최근 64마디; 지금은 48) [현재 PhraseEstimator.bars]
                     ├─ (B1) 저지연 인과 추정 (매 마디 경계, 과거만)
                     │      반복 유사도(lag 4·8·12·16·20·24·32·36·40·44·48)
                     │      AABA/블루스/ABAC 템플릿 점수 · 경계 위상
                     │      → 신뢰도 문턱 → collecting / weak / proposal / held
                     │      → 사용자 수락 전에는 구조·카운트 변경 없음
                     └─ (B2) 지연 블록 재추정 (4~8마디마다, 최근 16~32마디 창)
                            SSM(마디) + 체커보드 새로움(4~8마디) → 경계 후보
                            라플라시안 스펙트럴 클러스터링(오프라인 계산, 워커/메인 유휴 시간)
                            → 기능 라벨(intro/verse/pre-chorus/chorus/bridge/outro/tag/vamp)
                            → 이전 제안을 '확정/유력/약함'으로 갱신 (카운트는 앞으로만)
```

- **(B1)은 과거 마디만 본다.** 마디 경계에서 한 번(110~180 BPM에서 1.3~2.2초), 비용 < 5 ms/마디(현재 목표와 같음).
- **(B2)는 지연을 허용한다.** 최근 16~32마디(약 20~55초)를 창으로 다시 계산해 경계를 더 정확히 찾고 라벨을 붙인다. 결과는 다음 마디 경계부터 반영하며 과거로 되감지 않는다. 마디당 20개 남짓한 숫자와 64×64 SSM(4,096셀)은 JS에서 1 ms 이내이며, 라플라시안 고유분해는 64×64에서 약 수 ms~수십 ms라 워커 추론 사이 유휴 시간에 돌린다.
- **(A)는 모델 교체 여지**를 남긴다. 지금의 Beat This! small은 비인과 30초 블록이라 결과가 0.25~0.5초 간격으로 온다. Beat This! Live가 ONNX로 안정되면 같은 `Tracker` 인터페이스(`update(estimate, now)`) 뒤에서 교체한다.
- **"오프라인 구조 제안 vs 실시간 저지연 추정"의 구분**: 이 POC는 마이크 입력만 받으므로 파일 전체를 미리 아는 진짜 오프라인이 없다. 그래서 오프라인에 해당하는 것은 (B2) 지연 재추정과, 저장소 밖 교사 도구(allin1·MSAF·librosa)로 만든 평가·라벨이다. 사용자가 나중에 음원 파일을 넣는 기능을 넣는다면 전체 곡 분석(B0)을 (B2) 앞에 둘 수 있다.

### 5.2 특징량 / Features

| 특징 | 계산 | 차원 | 모읍 단위 | 쓰임 | 비용 |
| --- | --- | --- | --- | --- | --- |
| 대역 에너지 | 멜 밴드 중심 주파수 <250 / 250~2k / >2k Hz 합, 마디 합=1 정규화 | 3 | 마디 | 인트로·브레이크·쇼트 코러스·쇼트 대비 | 이미 계산 |
| 크로마(HPCP 유사) | 55~2000 Hz 멜 밴드를 MIDI 반음으로 접기 | 12 | 마디 합 | A/A/B/A, 반복, 블루스 상대 매칭 | 이미 계산 |
| 피치 프로파일 | 멜 스펙트럼 피크(150~1600 Hz) 보간→반음 | 12 | 마디 합 | 블루스 이동·전조 | 라이브/자동 모드에서 이미 계산(`capturePitch`) |
| **베이스 크로마(v2)** | 40~250 Hz 대역을 반음으로 접기 | 12 | 마디 | rhythm changes·블루스 I–IV–V 루트, B 대비 | +12덧셈/프레임 |
| 플럭스/온셋 강도 | 프레임 간 로그 멜 양수 차이 합 | 1 | 프레임→박 | 온셋 밀도, 박 악센트(`accent`) | 이미 계산 |
| **MFCC 또는 대역 비(v2)** | 로그 멜에서 DCT 13계수(또는 8개 대역 비) | 13 | 마디 평균 | 음색 대비(인트로/브레이크/브릿지), 솔로 vs head | 프레임당 DCT 13×128 곱, 50/s |
| 저역 비(low ratio) | 마디 저역 에너지 / 직전 8마디 중앙값 | 1 | 마디 | 브레이크·스톱타임·베이스 정지 | 무시 |
| 템포·박 신뢰도 | 추적기 `confidence`, `period`, `barConfidence`, `settled` | 4 | 분석 메시지 | 루바토/드리프트 감지, 제안 억제 | 이미 있음 |
| 조 프로파일 | 12크로마의 회전 상관 | 1 | 창 | 전조 배지, 블루스 상대 매칭 보조 | 저렴 |

### 5.3 유사도·새로움·묶음 / Similarity, novelty, grouping

- **마디 SSM**: `S[i][j] = p.harmony × cos(chroma_i, chroma_j) + p.energy × (1 − L1(energy_i, energy_j)/2)`. 현재 `studio` 0.85/0.15, `live` 0.95/0.05를 유지하고, 베이스 크로마는 크로마 쪽에 0.8/0.2 비율로 합성한다(제안값, P4에서 검증).
- **체커보드 새로움**: `N(b) = Σ C(m,n) S[b+m][b+n]` (커널 너비 4 또는 8마디, 가장자리 가우시안 감쇠). 대각선의 피크가 구간 경계 후보. 마디 단위이므로 8카운트 정렬(짝수 마디)만 채택.
- **반복 자기상관**: `repeatScore(lag)`을 4·8·12·16·20·24·32 등에서 비교(현재 `repeatScore`). 긴 lag가 짧은 lag보다 뚜렷해야(현재 `score − shorterRepeat ≥ 0.045`) AABA/32·블루스 12를 채택.
- **템플릿 점수**: 현재 `aabaCandidate`(A1–A2, A1–A3, A2–A3 유사 vs B 대비), `findBlues`(토닉/서브도미넌트 군집, 이동, 턴어라운드), `findLearnedForm`(4·8마디 군집 이름 A/B/C)을 유지하고, v2에서 ABAC·rhythm changes·16마디·verse–chorus(후렴 반복) 후보를 더한다.
- **라플라시안 클러스터링(B2)**: [P3]의 정규화 라플라시안 `L = I − D^(−1/2) A D^(−1/2)`의 하위 고유벡터(마디 32~64개이면 2~4차원)로 구간 묶음을 정하고 경계를 찾는다. 브라우저에서 64×64 정도는 누적 회전(QR) 반복으로 충분하다(P4에서 측정).

### 5.4 불확실도와 신뢰도 — 추측 남발 방지 / Uncertainty gating

| 상태 | 조건(제안) | 화면 | 카운트/구조 |
| --- | --- | --- | --- |
| `collecting` | 최소 이력(16마디) 미만 | "자동 분석 중 (n/16마디)" | 변화 없음 |
| `weak` | 문턱 미달, 후보 간 차 < 0.10 | "신호가 약해 유지 중" (+ 한 코러스 뒤 "후보 미확정: 가장 근접 …") | 변화 없음 |
| `proposal` | 템플릿 문턱 통과 2마디 연속, 신뢰도 ≥ 0.65(음원)/0.58(라이브) | "8마디 후보 · 유력" / "AABA 후보 · B 구간 추정" + 수락 버튼 | 사용자 수락 전 변화 없음 |
| `confirmed` | 제안 수락 또는 해제 뒤 같은 후보 재확인 | "근거 강함" | 사용자 수락 시 적용 |
| `held` | 라이브에서 직전 안정 제안, 최대 8마디 | "후보 유지 · 신호 흔들림" | 변화 없음 |
| `manual` | 수동 보정 뒤 보류(음원 32마디/라이브 16마디) | "수동 보정 후 대기 (n마디 남음)" | 변화 없음 |
| `free` | 박 신뢰도 하락·주기 분산(루바토) | "박자 자유 — 구조 제안 멈춤" | 변화 없음 |

신뢰도는 확률이 아니다. 지금처럼 문턱 대비 비율·여백을 0~1로 보여 주되 퍼센트로 표시하지 않는다. 한 번에 후보는 하나만, 새 제안은 이전 제안과 다를 때만, 경계는 1박·짝수 마디만. 자동 전환은 P5 평가에서 오탐 롤백 < 5%가 확인되기 전까지 기본 꺼짐을 유지한다.

### 5.5 라이브 변주·루바토·애드리브 폴백 / Live fallback rules

1. **박 추적 신뢰도 낮음**(`!settled` 또는 `confidence < 0.5` 2회 연속): 구조 창을 유지하되 새 제안 금지, `free` 표시. 다시 안정되면 `held`/`softReset`(라이브) 규칙으로 직전 제안을 유지.
2. **템포 드리프트**: `period`가 8마디에 걸쳐 ±8% 이상 변하면 "템포 변함" 배지. 시계는 추적기가 계속 보정하며, 구조 경계는 고정 마디 수가 아니라 박 위상에 맞춘다.
3. **스톱타임·브레이크**: 저역 비 < 0.6이 1~2마디 → 경계 후보 강화(새로움 +), 템포 오류·무음 종료로 처리하지 않는다. 3초 이상 완전 정지는 기존대로 곡 종료.
4. **트레이딩 4·8**: 4마디 간격 음색·악센트 전환 반복은 `trading4`로 표시. 8마디 프레이즈 제안보다 우선하지 않는다(프레이즈는 유지).
5. **태그·엔딩**: 확인된 cycle이 끝난 뒤 2·4마디 반복이 2회 이상 이어지면 `tag`로 표시하고 cycle 수를 늘리지 않는다.
6. **뱀프**: lag 1~4마디 반복 유사도 > 0.90이고 새로움 낮음 → `vamp`. "기다리는 중" 표시, 새 구간 제안 없음.
7. **애드리브·변주**: 라이브 모드(화성 0.95)와 `held` 8마디 유지로 흡수. 연속 16마디 이상 반복 근거가 없으면 제안 철회.
8. **변박·3/4**: 다운비트 간격 통계가 3박·6박으로 일관되면 "박자 미지원" 안내(카운트는 4/4로 유지). 3/4 지원은 별도 과제.

---

## 6. 현재 코드와의 차이(Gap)와 단계별 로드맵 / Gap analysis and roadmap

### 6.1 Gap 분석 (기준: 2027-01-02 `main` 35e9e7e, 이 PR)

| 항목 | 현재(파일·값) | v2 요구 | 차이 | 단계 |
| --- | --- | --- | --- | --- |
| 기본 구조 선택 | 이 PR 전: `#form` 첫 값이 `8마디 프레이즈`(`renderLanguage()`의 `\|\| "phrase8"`) | 새 방문은 `자동 감지`(`auto`) | **이 PR에서 수정**. 저장된 선택값 없음 → 마이그레이션 없음 | 완료(이 PR) |
| 구조 라벨 | `FORMS`: `phrase8`, `aaba`(A1/A2/B/A3), `blues12`, `phrase4`, `phrase12`, `phrase16`, `none` | §2.1 라벨(intro·verse·pre-chorus·chorus·post-chorus·bridge·interlude·solo·trading·shout·tag·vamp·turnaround·outro) | 기능 라벨·구간 이름 어휘 없음. i18n 키 필요 | P5 |
| "chorus" 용어 충돌 | `aaba`/`blues12`의 `unit: "chorus"` = 재즈 cycle | cycle과 팝 chorus(싸비)를 문서·화면에서 구분 | 문서만 구분, 내부 키 정리는 P5 | P5 |
| 마디 특징 | 3대역 에너지(합=1), 크로마 12, 피치 12, `accent` 1 (`form-features.js`) | + 베이스 크로마, MFCC/대역비, 온셋 밀도, 저역 비, 템포 신뢰도 | 5종 추가 필요 | P4 |
| 유사도 | 가중 크로마+에너지(0.85/0.15, 라이브 0.95/0.05) | + 베이스 가중, MFCC 음색 거리(새로움용) | `similarity()` 확장 | P4 |
| 경계 찾기 | `boundaryPhase()` 휴리스틱 합(새로움 0.12·악센트 0.25·고역 0.4·저역 0.23) | 마디 SSM + 체커보드 새로움(4·8마디) 정식 구현 | 새 함수·시험 | P4 |
| 후보 길이·템플릿 | `CANDIDATES=[8,12]`(프레이즈), `findAaba`, `findBlues`, `findLearnedForm`(12~48) | + 4·16·20·24·32·36·40·44·48 후보, ABAC·rhythm changes·16마디·verse–chorus | 후보 확장·오탐 시험 | P4/P5 |
| 구간 묶음 | 4·8마디 블록 유사도 임계값(0.82/0.72) | 라플라시안 클러스터링(B2) | 고유분해·시험 | P5 |
| 기능 라벨 | 없음 | intro/verse/pre-chorus/chorus/bridge/outro/tag/vamp/trading | 오프라인 교사·규칙 + 지연 재추정 | P5 |
| 2단 재추정 | 없음(마디마다 한 번의 인과 추정) | (B1) 인과 + (B2) 지연 블록 재추정 | 워커 메시지·창 관리 | P5 |
| 박 추적 | Beat This! small(비인과 30초 블록), 0.5→0.25초 간격, 170 ms GPU/470 ms CPU | 인과 저지연(Beat This! Live ONNX 후보) | 체크포인트 변환·상태 캐시·지연 측정 | P6 |
| 실연주 폴백 | 라이브 모드(완화 문턱, 8마디 유지, 16마디 보류) | §5.5 `free`·`trading`·`tag`·`vamp`·드리프트 규칙 | 상태·문구·시험 | P5/P6 |
| 평가 | 합성 스윙 8곡·합성 코퍼스, Node 66개 시험, 브라우저 `ui.html` 8개 검사 | `mir_eval` 기반 실제 곡 프로토콜, 로컬 20곡 + 공개 주석 | 평가 스크립트·주석 형식 | P4 |
| 텔레메트리 | `barcount.form.proposal`(phraseBars·atBar·boundary·confidence·pattern·section) | + `form.auto_switch`·`form.rollback`, `confidenceLevel`, `novelty`, `label` | 로거 이벤트·값 추가 | P5 |

### 6.2 단계별 로드맵 / Phased roadmap

v1의 P1·P2·P3(탭 보정, 8·12마디 프레이즈 제안, AABA·블루스 구간 제안)는 PR #12~#14·#17·#20에서 이미 구현됐다. v2는 그 다음을 P4~P6으로 둔다.

| 단계 | 범위 | 산출물 | 완료 기준(시험 포함) |
| --- | --- | --- | --- |
| **P4 — 특징·경계·평가 기반** | 마디 특징 확장(베이스 크로마·MFCC/대역비·온셋 밀도·저역 비), 마디 SSM·체커보드 새로움, 후보 길이 확장, `mir_eval` 호환 평가 스크립트·주석 형식(JAMS 유사 JSON) | `form-features.js`·`form-estimator.js` 확장, `poc/eval/`(로컬 전용, 오디오 미포함) 평가 스크립트, 합성 시험 | 합성 8·12·32마디에서 경계 ±0마디 ≥ 85%, 마디·8카운트 중간 경계 0건, 구조 비용 < 5 ms/마디, 추적기 간격 시험 불변, 회귀 시험 전체 통과. 로컬 20곡에서 v1 대비 HR@0.5F·PWF 비하락 |
| **P5 — 기능 라벨·지연 재추정** | (B2) 지연 블록 재추정(16~32마디 창, 4~8마디마다), 라플라시안 묶음, 기능 라벨(intro·verse·pre-chorus·chorus·bridge·interlude·solo·trading·tag·vamp·outro), ABAC·rhythm changes·verse–chorus 템플릿, `free`·`trading`·`tag`·`vamp` 폴백, `form.auto_switch`·`form.rollback` 이벤트 | 엔진 확장, i18n 문구(ko/en), 텔레메트리, 문서 결과표 | 기능 라벨(chorus·bridge) P/R ≥ 0.70(로컬 20곡 또는 공개 주석 부분집합), AABA B 진입 ±1마디 ≥ 75%(v1 기준 유지), 오탐 롤백 < 5%, 0.80 미만 자동 전환 0건(자동 전환은 옵트인 유지) |
| **P6 — 인과 추적기·저지연** | Beat This! Live 체크포인트 1종(live 또는 live_zero) ONNX 변환·검증, 프레임 상태 캐시 스트리밍, 추론 지연·RTF 측정, 템포 드리프트·루바토 폴백 정교화, (선택) 오프라인 파일 분석(B0) | 변환 스크립트, `Tracker` 교체, 비교 문서(현행 small vs Live) | 로컬 20곡에서 다운비트 F1 비하락(또는 개선), 소리→결과 지연 중앙값 250 ms 이하(현행 목표 500 ms), CPU 모드에서도 실시간 유지, 롤백 경로 시험 |

P4는 모델·외부 의존성 없이 끝나고, P5는 제안 우선 원칙을 유지하며, P6은 추적기 교체만 따로 검증한다. 각 단계는 실패하면 이전 단계 결과로 남는다.

---

## 7. 정량 평가 프로토콜 (`mir_eval` 기반) / Evaluation protocol

### 7.1 데이터

- **로컬 20곡**(v1 전략에서 정한 스윙·재즈·블루스 20곡): 음원은 저작권 때문에 저장소 밖에 두고, 주석(마디 번호·구간 이름·기능 라벨, 최소 2명 또는 1명+검토)만 개인 로컬 JSON으로 관리한다. 문서에는 집계 지표만 남긴다.
- **공개 주석**(선택, 비상업 연구): SALAMI-pop 부분집합(CC0)·Harmonix Set 부분집합(CC BY 4.0)으로 기능 라벨·경계 일반화 확인. RWC-J/RWC-P(CC BY-NC 4.0)·WJazzD(ODbL)는 재즈 솔로 구조 확인용, 저장소 미포함. Isophonics는 회귀 확인용(약관 주의).
- **합성 코퍼스**(저장소 포함, `poc/test/swing-synth.js`): 정답을 아는 8·12·32마디 합성으로 회귀 시험. 합성 결과는 실제 음반 정확도를 뜻하지 않는다는 [종합 정리](summary.md) 원칙을 유지한다.
- **표본의 한계**: 20곡은 통계적 일반화에 작다. 결과는 신뢰구간과 곡별 표로 보고하고, 공개 데이터셋 수치는 선행 연구 값과 나란히 비교한다.

### 7.2 절차

1. 주석을 마디 격자로 적는다: `{ bars: [{index, time, beatPeriod}], boundaries: [{bar, label}], functions: [{bar, bars, label}], beats: [time], downbeats: [time] }`.
2. 오프라인 배치(교사 없이 엔진 그대로): 녹음 파일을 `poc`와 같은 전처리로 읽어 `BeatClock`·`PhraseEstimator`(또는 P4·P5 확장)에 흘려 `form.proposal` 시점·내용을 기록한다.
3. `mir_eval`로 계산: `mir_eval.segment.detection`(HR@3s·HR@0.5s), `mir_eval.segment.deviation`, `mir_eval.segment.pairwise`(PWF), `mir_eval.segment.nce`, `mir_eval.beat.f_measure`(70 ms), `mir_eval.beat.continuity`(CMLt/AMLt). 마디 단위 적중(±1마디)은 자체 계산.
4. 실시간성은 기기에서 측정: `modelRun` 중앙값·최대, 구조 계산 ms/마디, 소리→제안 지연(마디 경계로부터).
5. 사용자 안전 지표는 옵트인 텔레메트리 JSON에서 오프라인 집계: 자동 전환 대비 롤백 비율, 제안 수락률, 수동 보정 뒤 4마디 내 재수정률.

### 7.3 목표(수용 기준)

| 지표 | v1 기준 | v2 목표 |
| --- | --- | --- |
| 8마디·12마디 경계(합성) | ±0마디 ≥ 80% | ±0마디 ≥ 85%, 중간 전환 0 |
| AABA B 진입 | ±1마디 ≥ 75% | ±1마디 ≥ 80% |
| B 진입 정밀도·재현율 | ≥ 0.70 | ≥ 0.70 유지 |
| 기능 라벨(chorus·bridge) | — | P/R ≥ 0.70 |
| HR@0.5F / PWF(로컬 20곡) | 미측정 | v1 대비 비하락, 문서에 값 기록 |
| 다운비트 F1@70ms(로컬 20곡) | 미측정 | 현행 small 기준값 기록, P6에서 비하락 |
| 소리→결과 지연 | 중앙값 ≤ 500 ms | ≤ 500 ms 유지, P6에서 ≤ 250 ms |
| 구조 비용 | < 5 ms/마디 | < 5 ms/마디 유지 |
| 오탐 롤백 | < 5% | < 5%(자동 전환 옵트인) |

---

## 8. 이번 PR의 기본값 변경 / Default change in this PR

- `poc/src/engine/form.js`: `AUTO_FORM = "auto"`, `DEFAULT_FORM_CHOICE = "auto"`, `pickFormChoice(selected, { learned })` 추가. 유효한 값(`auto`, `FORMS`의 키, 학습 구조가 있을 때 `learned`)은 그대로 두고 그 밖(빈 값·미지원 값)은 `auto`로 돌린다.
- `poc/src/ui/main.js`: `renderLanguage()`의 `$("form").value || "phrase8"`을 `pickFormChoice(...)`로 바꿨다. `renderFormOptions()`도 같은 함수를 써서 `auto`, `FORMS`, `learned` 밖의 값을 막는다. `autoFormSelected()`는 상수 `AUTO_FORM`을 쓴다.
- **기존 저장값 처리**: 코드 어디에도 구조 선택을 `localStorage`에 저장하지 않는다(`listen-mode.js`의 음원/라이브, `i18n`의 언어, `logger.js`의 조정 기록만 저장). 따라서 마이그레이션할 기존 값이 없다. 방문 중 고른 값은 메뉴가 값을 유지하므로 언어를 바꿔도 유지되고(시험 확인), 새로 열면 다시 `auto`로 시작한다. 선택 저장이 필요하면 별도 키(`hp:barcount:form:v1` 등)를 만드는 후속 결정으로 남긴다.
- **자동 감지의 뜻**: `auto`는 현재 세는 구조(기본 8마디 프레이즈)를 유지한 채 자동 찾기 줄을 켜고, 후보를 **제안만** 한다. 수락(`… 사용` 버튼) 전에는 구조·카운트가 바뀌지 않는다. 자동 찾기가 켜져 있는 동안 워커의 `capturePitch`와 마디 특징 수집이 돌지만(프레임당 68빈 피크 탐색), 비용은 추론 예산의 2% 미만이다.
- **버전**: `000.002.000` → `000.002.001`(패치). 버전 규칙상 minor는 "사용자가 보는 기능이 새로 추가"될 때인데, 자동 찾기라는 기능은 이미 있고 이번에는 기본 선택값만 바꾸는 동작 수정이므로 패치로 올렸다. 기본 경험 변경을 기능 추가로 보면 `000.003.000`이 된다(남은 결정 사항 1).
- **바꾸지 않은 것**: `FORMS`, 추정기 문턱·알고리즘, 텔레메트리 이벤트, 문구(`form.auto` = "자동 찾기 · 제안만" / "Auto find · suggestions only")는 그대로다.
- **시험**: Node 단위 시험 66/66 통과(신규 1개: 기본값·유효 선택 유지·하드코딩 `phrase8` 제거 확인), 브라우저 `poc/test/ui.html` 8/8 통과(Playwright, 2027-01-02). 실제 페이지를 열어 `#form` 값 `auto`, 자동 찾기 줄 표시, `aaba` 선택 뒤 언어 전환에도 유지 확인(합성 확인, 모델 파일은 미탑재 환경이라 오류 상태 표시는 정상).

---

## 9. 참고 문헌·출처 / References (2027-01-02 확인)

**음악 이론·용어**
- [T1] Open Music Theory 2e, *AABA Form and Strophic Form* — https://viva.pressbooks.pub/openmusictheory/chapter/aaba-and-strophic-form/ (CC BY-SA 4.0)
- [T2] Open Music Theory 2e, *Form in pop/rock music – Overview* (verse-chorus, prechorus, postchorus, bridge) — https://openmusictheory.github.io/popRockForm.html (CC BY-SA 4.0)
- [T3] Jazzfuel, *Jazz Terms Explained* (AABA, head, bridge, rhythm changes, shout chorus, trading fours) — https://jazzfuel.com/jazz-terms-explained/
- [T4] Evan Rogers, *Big Band Arranging 16: Solos & Backgrounds* (trading fours, solo form) — https://www.evanrogersmusic.com/blog-contents/big-band-arranging/solos-and-backgrounds
- [T5] Armon.ai, *Head–solos–head: the form of the jazz arrangement* — https://armonai.app/en/lessons/head-solos-head
- [T6] "싸비/사비" 현장 용어: 나에게 들.. (일본어 위키백과 サビ 번역·소개) — https://m.blog.naver.com/johnoh125/220999473958 ; 초이스뮤직 송폼 글 — https://m.blog.naver.com/chois_choice_/222212637662 ; 유스스테이지 「노래 구성」 — https://youthstage.co.kr/%EB%85%B8%EB%9E%98%EA%B5%AC%EC%84%B1/ (2026-09-15)
- [T7] 기존 barCount [종합 정리 §3](summary.md)의 린디합·발보아 템포·구조 정리(8마디 또는 32마디 AABA)

**논문**: [P1] Foote 2000 — https://ieeexplore.ieee.org/document/869637/ · [P2] Paulus, Müller & Klapuri 2010 — https://www.audiolabs-erlangen.de/media/pages/fau/professor/mueller/publications/488597e627-1275083098/2010_PaulusMuellerKlapuri_STAR-MusicStructure_ISMIR.pdf · [P3] McFee & Ellis 2014 — https://archives.ismir.net/ismir2014/paper/000319.pdf · [P4] Nieto & Bello 2016 — https://archives.ismir.net/ismir2016/paper/000043.pdf · [P5] Wang, Hung & Smith 2022 — https://doi.org/10.1109/ICASSP43922.2022.9747252 · [P6] Kim & Nam 2023 — https://arxiv.org/abs/2307.16425 · [P7] Foscarin, Schlüter & Widmer 2024 — https://arxiv.org/abs/2407.21658 · [P8] Juhász, Widmer & Schlüter 2026 — https://ismir2026program.ismir.net/poster_187.html (PDF: https://archives.ismir.net/ismir2026/paper/000053.pdf) · [P9] Heydari, Cwitkowitz & Duan 2021 — https://arxiv.org/abs/2108.03576 ; BeatNet+ (Heydari & Duan, TISMIR 2024) — https://transactions.ismir.net/articles/10.5334/tismir.198 · [P10] Liu et al. 2023 — https://ieeexplore.ieee.org/document/10219926/ · [P11] Pires & Queiroz 2011 — http://smc.afim-asso.org/smc11/papers/smc2011_144.pdf

**오픈소스·데이터**
- Beat This! — https://github.com/CPJKU/beat_this (MIT) · Beat This! Live — https://github.com/CPJKU/beat_this_live (MIT) · madmom — https://github.com/CPJKU/madmom (코드 BSD 3항 유사, 모델·데이터 CC BY-NC-SA 4.0)
- MSAF — https://github.com/urinieto/msaf (MIT) · All-In-One — https://github.com/mir-aidj/all-in-one (MIT) · librosa — https://github.com/librosa/librosa (ISC) · mir_eval — https://github.com/craffel/mir_eval (MIT)
- BeatNet — https://github.com/mjhydri/BeatNet (CC BY 4.0) · essentia.js — https://github.com/MTG/essentia.js (AGPL-3.0) · Meyda — https://github.com/meyda/meyda (MIT) · web-audio-beat-detector — https://github.com/chrisguttandin/web-audio-beat-detector (MIT) · ONNX Runtime Web — https://github.com/microsoft/onnxruntime (MIT, npm 1.31.1)
- SALAMI — https://github.com/DDMAL/salami-data-public (CC0) · Harmonix Set — https://github.com/urinieto/harmonixset (주석 CC BY 4.0) · Isophonics — https://isophonics.net/content/reference-annotations.html · RWC 2.0 주석 — https://github.com/rwc-music/rwc-annotations (CC BY-NC 4.0) · Weimar Jazz Database — https://jazzomat.hfm-weimar.de/download/download.html (ODbL) · iReal Pro 약관 — https://store.irealpro.com/terms (독점)

**인트로·무인트로·중간 진입 (2027-01-02 개정에서 추가, 모든 URL HTTP 확인)**
- [T8] Evan Rogers, *Big Band Arranging 19: Form & Structure* (인트로 8–16마디, 마지막 4–8마디·뱀프·솔로 인트로, "No intro") — https://www.evanrogersmusic.com/blog-contents/big-band-arranging/form-and-structure
- [T9] W. Scott Jazz, *Intro — Deep-Dive for Vocalists* (4·8·16마디 단위로 세는 관례, 16마디 인트로 예시) — https://www.wscottjazz.com/education/deep-dive-for-vocalists/intro/
- [T10] Piano and Voice with Brenda, *Vocal Jazz Introductions* (4·8·16마디, 15–30초, 발라드 4마디·스윙 8~16마디, 마지막 4/8마디·루바토 버스) — https://pianoandvoicewithbrenda.com/vocal-jazz-introductions/
- [T11] M. P. Mossman, *Arranging for Big Band 1-2-3* (Hal Leonard 발췌, 4마디 진행·뱀프, "Sometimes, just starting with the theme works just fine") — https://www.wcupa.edu/music/documents/jazzMaterials/mossman/Arranging%20for%20Big%20Band%20123.pdf
- [T12] Danny Fratina, *Anatomy of an Arrangement: Bill Holman's "Kissin' Bug"* (스윙 시대 Count Basie "Swingin' the Blues" 무인트로, Artie Shaw "Man From Mars" 4마디 인트로) — https://www.dannyfratina.com/articles/anatomy-of-an-arrangement-bill-holmans-kissin-bug/
- [T13] D. M. Spragg, *SY Oliver Arrangements* ("Swing High" 4마디 인트로, AABA 32마디) — https://www.colorado.edu/amrc/dorseyoliverarrangements
- [T14] L. A. Miller, *The Popular American Ballad from 1920–1950* (인트로 2~16마디) — https://hdl.handle.net/2022/21085
- [P12] D. T. Tough, *An Analysis of Common Songwriting and Production Practices in 2014-2015 Billboard Hot 100 Songs*, MEIEA Journal 17(1), 2017 — https://doi.org/10.25101/17.4 (PDF: https://meiea.wildapricot.org/resources/Journal/Vol.17/MEIEA_Journal_2017_Tough.pdf)
- [P13] D. T. Tough, *Teaching Modern Production and Songwriting Techniques: What Makes a Hit Song?*, MEIEA 2013 — https://doi.org/10.25101/13.6
- [P14] D. Mignogna, *Canzoni a Sanremo, dal CD allo streaming: analisi delle durate e delle introduzioni*, 2025 — https://doi.org/10.60923/issn.2280-9481/22117
- [N1] Ohio State News, *Has music streaming killed the instrumental intro?* (2017-04-04) — https://news.osu.edu/has-music-streaming-killed-the-instrumental-intro
- [N2] H. Léveillé Gauvin, *On popular music and media…* (Ohio State 박사논문, 2018; 인트로 23초→5초, −78% 재인용) — https://rave.ohiolink.edu/etdc/view?acc_num=osu1523284232353463
- [N3] Joe Bennett, *Songs with no intros – and Oasis* (2024-09-02; 비틀즈 188곡 중 25곡=13% 무인트로) — https://joebennett.net/2024/09/02/no-intros/
- [D7] **JSIR (Jazz Standards for Information Retrieval)** — Lee & Jeong, arXiv:2610.15356, 2026 (https://arxiv.org/abs/2610.15356); 저장소 https://github.com/MALerLab/JSIR (주석 CC BY-SA 4.0; 267녹음·44스탠더드). README 통계표와 공개 주석 파일 직접 집계
- [D8] **JSD (Jazz Structure Dataset)** — Balke, Reck, Weiß, Abeßer, Müller, *JSD: A Dataset for Structure Analysis in Jazz Music*, TISMIR 2022 — https://transactions.ismir.net/articles/10.5334/tismir.131 (340녹음, 67.35% 인트로·23.53% 아웃트로, 인트로 229개 59.76분)
- 참고: [P15] H. Léveillé Gauvin, *Drawing listener attention in popular music: Testing five musical features arising from the theory of attention economy*, Musicae Scientiae 2017 원 논문 DOI — https://doi.org/10.1177/1029864917698010 (Crossref 메타데이터 확인; 출판사 페이지는 자동 요청을 403으로 막아 OSU 보도자료 [N1]과 박사논문 [N2]로 수치를 확인했다)

---

## 10. 남은 결정 사항 / Open decisions

1. **버전 자릿수**: 이번 기본값 변경을 패치 `000.002.001`로 볼지, 기본 경험 변경을 기능 추가로 보고 마이너 `000.003.000`으로 볼지. 권장: 패치(기능 신규 없음).
2. **구조 선택 저장**: 새로 열 때 항상 `auto`로 시작(현재, 최소 변경)할지, 사용자가 고른 구조를 기기에 저장(`hp:barcount:form:v1`)할지. 권장: 저장은 별도 결정, 우선은 현재대로.
3. **자동 전환 옵션**: 계속 제안만 할지, P5 평가에서 오탐 롤백 < 5% 확인 뒤 옵션으로 켤지. 권장: 평가 통과 전까지 제안만.
4. **화면 용어**: `form.auto` 문구를 "자동 찾기 · 제안만"으로 유지할지 "자동 감지"로 바꿀지. 재즈 `chorus`(cycle)와 팝 `chorus`(싸비)를 화면에서 어떻게 구분해 부를지(예: 재즈 "한 바퀴(코러스)", 팝 "후렴(싸비)").
5. **P6 모델**: Beat This! Live의 어느 체크포인트(live·live_zero·live_large)를 ONNX로 옮길지. live_zero는 SCLM 1프레임으로 사실상 무지연을 노릴 수 있음. 웹 스트리밍 상태 캐시 구현 비용을 먼저 측정.
6. **오프라인 파일 분석(B0)**을 넣을지: 사용자가 녹음 파일을 넣으면 전체 곡 라벨을 먼저 보여 주는 기능. POC 범위(마이크만) 밖.
7. **라벨 세분화 수준**: pre-chorus·post-chorus·tag·trading을 화면에 모두 표시할지, 평가·내부용으로만 둘지. 사용자(댄서)에게 유용한 것은 프레이즈·chorus(cycle)·B·태그·트레이딩으로 보이며, 나머지는 접힌 정보로 둘 수 있다.
8. **비상업 데이터 사용**: RWC-J(CC BY-NC)·Isophonics를 로컬 평가에만 쓸지, 아예 쓰지 않고 자체 20곡·SALAMI·Harmonix(CC BY 4.0)만 쓸지. 권장: 자체 20곡 + SALAMI·Harmonix 중심.
9. **박자 확장**: 3/4·6/8(왈츠, 슬로우 블루스) 지원 시점. 현재는 "박자 미지원" 안내만.

---

## 11. 인트로 추정·무인트로·중간 진입 이론 및 통계 근거 (2027-01-02 개정) / Intro, no-intro and mid-song entry

사용자 지시(#18257): *"인트로 추정이 너무김 노래 시작 또는 중간에 듣기를 실행 했다면 들은 구간이 4,8,16마디 넘어가면 인트로 일리가 없음. 또, 이론상 인트로가 없을수도 있지 않나요? … 실제 음악, 재즈, 스윙 이론은 검색 해서 종합 분석 후 전략 적용을 원해요"*

이 절은 v000.003.000(`abc348f`)까지의 인트로 과대 추정 원인을 코드에서 확인하고, 재즈·스윙 교재와 팝·재즈 공개 주석을 바탕으로 길이 분포·무인트로 비율·중간 진입 사전확률을 정리한 뒤, 그 근거로 `poc/src/engine/section-label.js`의 인트로 점수를 다시 세운 기록이다. 기존 §1–§10은 그대로 둔다.

### 11.1 기존 코드의 과대 추정 원인 (기준 `main` `abc348f`, v000.003.000)

| # | 원인 | 위치·수식 |
| --- | --- | --- |
| (a) | **처음 들은 구간을 곡의 1마디로 취급** | `poc/src/engine/form-estimator.js` `currentSectionLabel()`이 `sectionIndex: this.completedSections.length`를 넘김 — 듣기 세션에서 완료된 구간이 없으면 언제나 0. `poc/src/engine/section-label.js:73` `intro: (sectionIndex === 0 ? 2.2 : -2) + …` — 곡 오프셋(재생이 0:00에서 시작했는지)을 아는 신호가 없는데 `sectionIndex === 0`에 로그점수 +2.2를 줌. `boundary.js`의 `add()`도 첫 마디를 그리드 기준점으로만 앵커함 |
| (b) | **인트로 확률의 상한·감쇠 없음** | `section-label.js:67` `short = bars <= 4 ? 1 : bars <= 8 ? 0.6 : 0.2` — 8마디를 넘어도 +0.2가 영구히 남음. 인트로 점수에 마디 수 감쇠·후보 제외가 없음. `bars`가 24·32가 되어도 점수는 2.2+0.2+(1−energy)×1.2−repeat 그대로 |
| (c) | **첫 구간이 경계 확정 전까지 무한히 자람** | `form-estimator.js` `add()`가 `this.sectionBars.push(bar)`로 계속 누적. 경계 확정은 `boundary.js:115-120` `barsSince >= minSectionBars(4) && probability >= confirmThreshold(0.72)`. 조용한 첫 구간의 전환 증거 `transitionEvidence`는 ≈0.056(0.12×novelty+0.25×accent), `clamp01(evidence×1.5)=0.084`; 누적식 `p = 1 − (1 − p×0.85)(1 − shaped)`의 고정점은 약 0.38 < 0.72 → 경계가 확정되지 않아 `sectionBars`가 24·32마디로 자라고, 마디마다 다시 계산되는 `currentSectionLabel()`이 계속 `intro`를 반환 |
| (d) | **무(無)인트로 케이스를 표현할 수 없음** | 6개 라벨 중 `intro`가 항상 후보이고 `sectionIndex === 0`이면 +2.2. 첫 구간은 완료 구간이 없어 `sectionRepeat()`이 0 → `−repeat` 감점도 작동하지 않음. 그래서 고에너지로 시작해도 인트로가 최상위가 됨 |
| (e) | **음향 특징이 인트로 판별에 거의 안 쓰임** | `sectionFeatures()`는 brightness(고역 비중)·midShare(중역 비중)·accent·rise만 계산. `midShare`(리드/보컬 존재 대리값)는 verse·chorus에만 `+0.4`로 쓰이고 intro에는 감점이 없음. 온셋·보컬 대역·화성 반복 특징 없음 |

같은 합성 마디를 `PhraseEstimator`에 흘려 옛 코드(`main`)와 이 PR을 비교하면:

| 입력(합성) | v000.003.000 (`abc348f`) | v000.003.001 (이 PR) |
| --- | --- | --- |
| 24마디 내내 조용한 첫 구간 | 1~24마디 **모두 intro**(확률 0.89→0.76) | 1~8마디 intro(0.69→0.54), 9마디부터 null(0.31→0.40) |
| 16마디 시끄러운 무인트로 오프닝(8마디 순환 화성) | 1~16마디 **모두 intro**(0.74→0.54) | 1~4마디 null, 5마디부터 chorus(0.44→0.64), intro 확률은 1~4마디 0.27·8마디 0.16 |
| 12마디 시끄러운 중간 진입(4마디 순환) | 1~12마디 **모두 intro**(0.74→0.54) | 1~4마디 null, 5마디부터 chorus(0.44→0.62), intro 없음 |

### 11.2 재즈·스윙 이론: 인트로 길이와 무인트로

| 문헌·교재 | 인트로 길이·형식에 대한 내용 | 출처 |
| --- | --- | --- |
| Evan Rogers, *Big Band Arranging 19* | 인트로는 보통 **8–16마디**. 방식: 곡 끝 4–8마디 인용, 그루브·뱀프, 솔로 악기(드럼·피아노), 무관 소재, 코랄. "**No intro** — 바로 A 섹션으로 시작하는 것도 강한 A 섹션이면 효과적인 선택" | [T8] |
| Armon.ai, *Head–solos–head* | 스몰 그룹 재즈 인트로 **4–8마디**(솔로 피아노, 드럼, ii–V 뱀프, 폼의 마지막 마디, 쓰인 인트로) | [T5] |
| W. Scott Jazz, *Intro* | "인트로는 **4·8·16마디** 단위로 세는 것이 관례. 빠른 곡일수록 헤드 앞에 더 많은 마디가 올 수 있다". 실제 라이브 예: 16마디 인트로 + 32마디 헤드 | [T9] |
| Piano and Voice with Brenda | 카운트오프 뒤 **4·8·16마디**. 보통 15–30초가 적당. "아주 느린 발라드는 4마디면 충분하지만, 빠른 스윙은 8~16마디가 필요할 수 있다". 마지막 4/8마디 인트로, 루바토 버스(rubato verse) | [T10] |
| M. P. Mossman, *Arranging for Big Band 1-2-3* | 빠른 인트로: 뱀프, 마지막 몇 마디 오케스트레이션, 4마디 진행(I–vi–ii–V). "Sometimes, just starting with the theme works just fine" | [T11] |
| Danny Fratina, 스윙 시대 형식 | Count Basie "Swingin' the Blues": **인트로 없이** 1코러스 헤드로 시작. Artie Shaw "Man From Mars": 4마디 인트로 | [T12] |
| D. M. Spragg, *SY Oliver Arrangements* | "Swing High"(1940): **4마디 인트로** + AABA 32마디 | [T13] |
| L. A. Miller, *Popular American Ballad 1920–1950* | 1920–50년대 발라드 인트로는 대개 **2~16마디** | [T14] |
| Harmonix Set 논문 | 전체 세그먼트의 81.1%가 다운비트에서 시작, 10%는 4박 위치에서 시작(1박 카운트인, 예: Hey Jude) | [D2] |

**종합**: 재즈·스윙 인트로의 정석은 4 또는 8마디, 빠른 곡·빅밴드는 16마디까지이며 2마디·카운트인·픽업도 있다. "무인트로로 바로 헤드"도 교재와 스윙 시대 실연주에 분명히 존재한다. 따라서 인트로 길이에는 상한이 있고, 인트로가 없는 곡도 정상적인 경우다.

### 11.3 실증 통계: 공개 주석 직접 집계와 문헌

공개 주석 데이터(Harmonix Set [D2], JSIR [D7])는 저장소에 재배포하지 않고, 각 저장소의 `segments/`·`structure/`·`beats/` 파일을 이 PR 작성 시점에 내려받아 집계했다(마디 수는 다운비트 사이 간격으로 계산; JSIR 평균 8.2마디는 데이터셋 README의 "mean bars 8.2"와 일치).

**(1) 재즈·스윙**

| 데이터 | 규모 | 인트로로 시작 | 무인트로 | 인트로 길이 분포(마디) | 길이(초) | 전체에서 인트로 비중 |
| --- | --- | --- | --- | --- | --- | --- |
| **JSIR** [D7] (재즈 스탠더드 녹음, CC BY-SA 4.0) | 267녹음·44스탠더드 | 184곡(68.9%) — 첫 섹션이 `intro` | 83곡(31.1%): `head` 74, `solo` 3 | 중앙값 6, 평균 8.2. <1마디(픽업·카운트인) 18.5%, 1–2 4.9%, 3–4 23.4%, 5–8 31.0%, 9–12 4.3%, 13–16 7.1%, 17–24 6.5%, 25–32 1.1%, >32 3.3%. **≤4마디 46.7% · ≤8마디 77.7% · ≤16마디 89.1% · >16마디 10.9%** | 평균 20.4, 중앙값 13.2 | 4.2%(README), 인트로 184개·1시간 02분 |
| **JSD** (Balke et al. 2022, TISMIR) [D8] | 340녹음 | 67.35%에 인트로(229개, 총 59.76분 → 개당 평균 약 15.7초) | 32.65%(아웃트로는 23.53%) | — | — | — |

**(2) 팝·대중음악**

| 데이터 | 규모 | 인트로로 시작 | 무인트로 | 인트로 길이 | 비고 |
| --- | --- | --- | --- | --- | --- |
| **Harmonix Set** [D2] (서양 대중음악, CC BY 4.0) | 912트랙 | 781곡(85.6%) | 131곡(14.4%): `verse` 58, `chorus` 56, 기타 17 | 중앙값 6마디, 평균 7.7. 3–4 33.9%, 5–8 35.6%, 9–12 11.9%, 13–16 6.0%, >16 5.1%; **≤4 41.4% · ≤8 77.0% · ≤16 94.9%**. 평균 15.8초, 중앙값 13.3초 | **인트로는 전체 트랙 시간의 6.1%**(12,334초/202,147초) |
| **Tough 2017** [P12], Billboard Hot 100 2014–2015 | 958곡 | 평균 12.29초·중앙값 12초, 43%가 0–10초 | 13.2% 무인트로; 약 13%가 코러스/훅으로 바로 시작(무인트로); 21%가 코러스로 시작 | — | "한 곡 전체(보컬 포함) 또는 보컬 아카펠라로 시작" |
| **Tough 2013** [P13], Hot 100 2011–2012 | 136곡 | 평균 11초, 56%가 0–10초 | 19% 무인트로; 24%가 코러스/훅으로 시작 | — | — |
| **Léveillé Gauvin 2017** [P15][N1][N2], US 톱10 1986–2015 | 303곡 | 보컬 진입 전 인트로 평균 23초(1980년대 중반) → 5초(2010년대 중반), **−78%** | — | — | 제목이 나오기 전 시간도 18% 짧아짐 |
| **Mignogna 2025** [P14], Sanremo 1983–2025 | 934곡 | 1992–2004 평균 약 15초 → 최근 5년 약 8초(약 −50%) | 연도별 무인트로 비율 집계(본문) | — | — |
| **Joe Bennett 2024** [N3] | 비틀즈 188곡 | — | 25곡(13%) 무인트로 | — | — |

**종합**

1. **길이**: 재즈·팝 모두 인트로 중앙값은 6마디, 8마디 이하가 약 77%다. 9–16마디는 재즈 11.4%·팝 17.9%, 16마디 초과는 재즈 10.9%(주로 자유·루바토 인트로)·팝 5.1%뿐이다. → 4·8마디까지는 인트로다운 길이, 9–16마디는 약화, 17마디 이상은 강한 근거 없이는 인트로로 보지 않는다.
2. **무인트로**: 재즈 녹음의 약 31–33%(JSIR 31.1%, JSD 32.65%), 팝 트랙의 약 13–14%(Harmonix 14.4%, Tough 2017 13.2%; 2011–12년은 19%)가 인트로 없이 시작한다. 빌보드 Hot 100의 21%는 코러스로 바로 시작한다. → 인트로는 필수가 아니다.
3. **중간 진입**: 곡 중간에서 듣기를 시작하면 첫 구간이 인트로일 사전확률은 인트로가 차지하는 시간 비중과 같다 — **Harmonix 6.1%, JSIR 4.2%**. 반대로 녹음이 0:00에서 시작하면 69–86%가 인트로로 시작한다. → "처음 들은 구간 = 인트로"는 시작 위치를 알 때만 성립한다.

### 11.4 이 PR의 변경 (`poc/src/engine/section-label.js`, v000.003.001)

1. **위치 사전확률 축소**: `intro`의 `(sectionIndex === 0 ? 2.2 : -2)`를 `INTRO_START_PRIOR_UNKNOWN = 1.75`(첫 구간·시작 위치 미상) / `INTRO_START_PRIOR_KNOWN = 2.2`(`context.songStartKnown === true`일 때만) / `INTRO_LATER_PRIOR = -2.5`(이후 구간)로 분리. 근거 §11.3-3. 0이 아니라 1.75로 둔 것은 사용자가 곡을 처음부터 재생했을 가능성도 실재하기 때문이며, 조용함·리드 부재·길이 감쇠가 나머지를 가른다.
2. **마디 수 감쇠(실측 분포)**: `INTRO_LENGTH_PENALTY` = ≤4마디 0, 5–8 0.35, 9–12 1.6, 13–16 2.3, 17–24 3.8, 25–32 5.5, **33마디 이상은 후보 제외**(`INFINITY`, `INTRO_MAX_BARS = 32`). `introLengthPenalty(bars)`로 노출. 근거 §11.3-1. 기존 `short`(+1/+0.6/+0.2)는 인트로 점수에서 제거하고 이 표로 대체했다.
3. **인트로 음향·형식 단서**: `(1 − energy)² × 2.4`(낮은 에너지), `clamp01(rise × 3) × 0.4`(램프업), `− repeat`(앞 구간을 반복하면 인트로가 아님), `− midShare × 0.5`(중역 비중 = 리드·보컬 존재 대리값이 높으면 인트로 감점). 근거 §11.2·§11.3.
4. **무인트로의 자연스러운 표현**: `chorus`의 첫 구간 감점 `−(sectionIndex === 0 ? 1.2 : 0)`을 제거. 빌보드 13.2% 무인트로·21% 코러스 시작, Harmonix 6.1% 코러스 시작·14.4% 무인트로 근거. 이제 에너지가 높고 리드가 있는 첫 구간은 코러스, 어중간하면 null이 된다.
5. **중간 진입 안전장치**: 인트로 전용 확신 문턱 `INTRO_CONFIDENCE_THRESHOLD = 0.5`(다른 라벨은 0.42 유지). 인트로가 최상위라도 0.5 미만이면 `label = null` — 억지 인트로 대신 추상 라벨로 후퇴한다.
6. **바꾸지 않은 것**: 벌스·프리코러스·브릿지·아웃트로의 점수식, `LABEL_CONFIDENCE_THRESHOLD = 0.42`, softmax 정규화와 반환 형식(`{ label, confidence, probabilities }`), `form-estimator.js` 호출 인터페이스.

임계값 검증(합성 `sectionFeatures`, `labelSection` 직접 호출):

| 상황 | 결과 | 인트로 확률 |
| --- | --- | --- |
| 조용한 4마디 첫 구간(brightness .10, accent .15) | `intro` | 0.71 |
| 조용한 8마디 스윙 인트로(.12/.20, midShare .25) | `intro` | 0.51 |
| 보통 4마디 첫 구간(.20/.25) | `intro` | 0.51 |
| 어중간한 4마디 첫 구간(.20/.36, energy .50) | `null` | 최상위 0.473 < 0.5 |
| 시끄러운 8마디 오프닝(.45/.45, midShare .5) | `chorus` | 0.15 |
| 조용한 9–12마디 첫 구간 | `null` | 0.26 |
| 조용한 16마디 첫 구간 | `null` | 0.15 |
| 조용한 17–32마디 첫 구간 | `null`(최상위 verse) | 0.04 → 0.01 |
| 조용한 33마디 첫 구간 | `null` | 0(후보 제외) |
| `songStartKnown: true` 조용한 4마디 | `intro` | 0.79(미상 0.71보다 높음) |

**한계**: `midShare`는 보컬/리드 검출기가 아닌 대리값(스템 없음)이고, 시작 위치 미상은 여전히 확률적으로만 다룬다. 실제 녹음의 인트로 음향 분포로 임계값을 재보정하려면 §7의 로컬 20곡 평가가 필요하다. 온셋 밀도·보컬 검출·화성 반복 특징은 P4 특징 확장에서 추가한다.

**시험**(2027-01-02, Node 22): `node poc/test/section-label-units.mjs` **18개**(기존 8 + 신규 10), `node poc/test/boundary-units.mjs` **10개**, `node poc/test/units.mjs` **66개** 모두 통과. 신규 시험: 길이 감쇠·32마디 제외, 4·8마디 스윙 인트로, 무인트로 시끄러운 오프닝=chorus, 중간 진입 고에너지=chorus, 어중간한 첫 구간 null, 9마디 이상 인트로 탈락, `songStartKnown` 사전확률, 추정기에서 24마디 조용한 첫 구간이 8마디 뒤 인트로 해제, 시끄러운 무인트로 오프닝 16마디 chorus, 화성 변화 있는 중간 진입 12마디 인트로 없음. **버전**: `000.003.000` → `000.003.001`(패치, 기능 추가 없는 오추정 개선).

---

## 12. BC-03 결정 — 자동 구조 전환 허용과 정본 정합 (2027-01-02) / Automatic form switch allowed (BC-03)

사용자 결정(2027-01-02 KST): *"BC-03: 기본 auto에서 0.80 이상 자동 전환을 정식 허용하되(별도 토글/고지·수동 복구 검증 포함), 메인 전략 정본과 회귀 시험을 맞추는 PR을 준비해 주세요."*

§1–§10의 "수락 전에는 구조를 바꾸지 않는다", §5.4의 "자동 전환은 기본 꺼짐 유지" 문구는 v2 설계 시점의 기록이다. 이 결정으로 기본 동작이 다음처럼 바뀌며, 이 절이 해당 문구를 대체한다.

### 12.1 적용 규칙

| 항목 | 결정 후 동작 |
| --- | --- |
| 설정 토글 | 설정 > **자동 구간 전환** `#autoSwitchEnabled` (기본 켜짐, 기기 저장 키 `barcount.autoSwitch`). 저장소를 막은 브라우저에서는 기본 켜짐으로 동작한다. |
| 토글 켜짐(기본) | `auto`에서 신뢰도 **0.80 이상** 후보가 제안 경계 또는 확정된 구간 경계(`shouldAutoApply(..., { autoSwitch: true })`)에서 수락 없이 자동 적용된다. 0.80 미만·제안 경계 전·보류(`held`)·약한 후보는 적용하지 않는다. |
| 토글 꺼짐 | 같은 0.80 이상 후보도 자동 적용하지 않고, 자동 찾기 줄에 제안과 **수락 버튼**(`#formAccept`, "N마디 사용"/"이름 사용")을 표시한다. 누르면 적용하고 구조 선택이 그 구조로 바뀌어 자동 찾기가 멈춘다. 구조 메뉴의 이름도 "자동 찾기 · 수동 수락"으로 바뀐다. |
| 수동 복구·고정 | 자동 전환 뒤에도 구조 메뉴에서 8·12·16마디·AABA 등 원하는 구조를 고르면 즉시 그 구조의 지도로 복구되고(`buildMap`), 선택이 `auto`에서 벗어나 이후 강한 후보를 무시한다. 수동 보정(`첫 박`, `새 프레이즈 시작` 등)은 기존처럼 보류를 만든다. |
| 고지 | 설정의 "자동 구간 전환" 절에 0.80 이상 경계 자동 적용, 끄면 수락 버튼 대기, 구조 메뉴 직접 선택 시 즉시 복구·고정을 적었다. 제안 줄 문구도 토글 상태에 따라 "경계에서 자동 적용" / "수락하면 적용"으로 구분한다. |
| 버전 | `000.003.001` → `000.004.000`. 사용자가 보는 설정 토글·수락 버튼·고지가 새로 추가된 기능이므로 `poc/src/version.js`의 버전 규칙(가운데 Minor: 사용자가 보는 기능 추가)을 따랐다. |

### 12.2 코드 변경

- `poc/src/engine/auto-switch.js` (신규): `AUTO_SWITCH_KEY = "barcount.autoSwitch"`, `DEFAULT_AUTO_SWITCH = true`, `pickAutoSwitch`, `readAutoSwitch`, `saveAutoSwitch`. `listen-mode.js`와 같은 방식으로 저장소 차단을 견딘다.
- `poc/src/engine/boundary.js`: `shouldAutoApply(result, { autoSwitch = true } = {})` — 토글이 꺼져 있으면 `false`. `AUTO_APPLY_MIN_CONFIDENCE = 0.8`은 그대로다.
- `poc/src/ui/main.js`: `autoSwitch` 상태, 설정 토글 변경 처리(`setAutoSwitch`), 토글에 따른 수락 버튼 표시·제안 문구·구조 메뉴 이름 갱신, `applyAutoForm()`에 `{ autoSwitch }` 전달, 수락 버튼으로 후보 적용(`chooseForm`).
- `poc/index.html`: 설정의 "자동 구간 전환" 절(`#autoSwitchEnabled`, 고지 문구)과 자동 찾기 줄의 수락 버튼(`#formAccept`, 기본 숨김).
- `poc/src/ui/i18n/ko.js`·`en.js`: `form.autoManual`, `form.searchProposalManual`, `form.searchSongProposalManual`, `form.searchAccept`, `form.searchUseSong`, `settings.autoSwitch`, `settings.autoSwitchEnable`, `settings.autoSwitchNote`.
- `poc/src/version.js`·`poc/package.json`: `000.004.000`.
- 문서: `README.md`, `docs/summary.md`의 "수락 전에는 바꾸지 않는다" 문구를 토글 기준으로 갱신.

### 12.3 회귀 시험 (2027-01-02, Node 24 · 격리 Chromium)

| 시험 | 결과 |
| --- | --- |
| `node poc/test/units.mjs` | **67/67**. 신규 1: 토글 기본 켜짐·저장·차단 저장소, 토글 게이트(0.80 경계 적용·0.799 미적용·꺼짐 미적용), 설정 마크업(`checked` 기본, 고지), 수락 버튼 마크업, 수동 수락 문구 |
| `node poc/test/boundary-units.mjs` | **11/11**. 신규 1: 토글 켜짐 0.80 경계 적용·0.799 미적용·꺼짐 0.80 이상 미적용(확정 경계 포함) |
| `node poc/test/section-label-units.mjs` | **18/18** |
| `poc/test/ui.html` (격리 Chromium) | **8/8** |
| 제품 페이지 합성 27개 검사 (격리 Chromium, 마이크 없이 `main.js`에 시험용 훅을 덧붙여 실행) | **27/27**: 토글 ON 0.80 경계 자동 적용·선택 `auto` 유지, ON 0.799 미적용, OFF 0.95 미적용·수락 버튼 표시·수락 시 적용·이후 강한 후보 무시, 자동 전환 뒤 12·16·8마디 수동 선택 즉시 복구·이후 0.99 후보 무시, 설정 기본 체크·고지 문구·구조 메뉴 이름 변경 |

**미실시**: 실제 곡 20곡과 실기기·마이크 시험은 이 환경에서 할 수 없어 BC-01 범위로 남긴다.

---

*작성: Pickle (에밀리) · 2027-01-02 KST. 판단 근거와 출처는 위 표와 §9, §11에 적었다. 이 문서는 공개 저장소용이며 비공개 전략·가격·개인정보를 담지 않는다. 후속 작업자는 §9의 URL에서 원문을 다시 확인하고, 확인되지 않은 수치는 추정으로 표시하기 바란다.*
