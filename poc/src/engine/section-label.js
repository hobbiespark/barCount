/**
 * Functional section labels, v1.1 (strategy step 3; intro revision 2027-01-02).
 *
 * Abstract repetition (A/B/C) and functional labels (intro, verse, chorus...)
 * are different tasks: verse and chorus both repeat, but differ in energy,
 * arrangement density and position. This module scores the six pop functions
 * from transparent section features and returns probabilities. Below the
 * confidence threshold the label is null: a wrong "chorus" on screen is worse
 * than no label, so callers fall back to abstract labels.
 *
 * Intro is treated differently from the other five functions because the
 * first section heard is NOT known to be the song's first bar. Listening can
 * start mid-song, and a random point in a recording is inside an intro only
 * ~6% of the time (intro is 6.1% of total track time in the Harmonix Set and
 * 4.2% in JSIR). So "first heard section" is a weak prior, intro must also
 * look quiet and sparse, its plausibility decays with section length using
 * the measured intro-length distribution, and beyond 32 bars it is not an
 * intro candidate at all. When intro is the best label but below
 * INTRO_CONFIDENCE_THRESHOLD, the result is null (no forced intro).
 *
 * 기능 섹션 라벨 v1.1(전략 3단계, 인트로 개정 2027-01-02).
 *
 * 추상 반복(A/B/C)과 기능 라벨(인트로·벌스·코러스 등)은 다른 과제다.
 * 벌스와 코러스는 둘 다 반복되지만 에너지·편곡 밀도·위치가 다르다.
 * 이 모듈은 투명한 섹션 특징으로 대중가요 여섯 기능을 점수화해 확률을
 * 돌려준다. 확신 문턱 아래에서는 라벨이 null이다. 틀린 "코러스" 표시는
 * 없는 것보다 나쁘므로, 호출자는 추상 라벨로 후퇴한다.
 *
 * 인트로는 다른 다섯 기능과 다르게 다룬다. 처음 들은 구간이 곡의 1마디라는
 * 보장이 없기 때문이다. 듣기는 곡 중간에서 시작될 수 있고, 임의의 지점이
 * 인트로 안일 확률은 약 6%뿐이다(Harmonix Set 전체 재생 시간 중 인트로
 * 6.1%, JSIR 4.2%). 그래서 "처음 들은 구간"은 약한 사전확률로만 쓰고,
 * 인트로는 조용하고 성긴 편곡이어야 하며, 마디 수가 늘수록 실측 인트로
 * 길이 분포에 따라 확률을 감쇠시킨다. 32마디를 넘으면 인트로 후보에서
 * 아예 제외한다. 인트로가 최상위지만 INTRO_CONFIDENCE_THRESHOLD 미만이면
 * 결과는 null이다(억지 인트로를 붙이지 않는다).
 */

export const SECTION_LABELS = ["intro", "verse", "prechorus", "chorus", "bridge", "outro"];

// Below this top probability, no functional label is shown.
// 이 확률 아래에서는 기능 라벨을 보여 주지 않는다.
export const LABEL_CONFIDENCE_THRESHOLD = 0.42;

// Intro needs a clearer margin than the other functions: the first section we
// hear may be a mid-song entry, so a weak intro falls back to null instead of
// claiming "intro". Measured with the empirical length bins below.
// 인트로는 다른 기능보다 분명한 우위가 있어야 한다. 처음 들은 구간이 곡
// 중간 진입일 수 있어 약한 인트로는 표시하지 않고 null로 후퇴한다.
export const INTRO_CONFIDENCE_THRESHOLD = 0.5;

// Intro length prior from public annotations (see docs/music-structure-auto-detection-strategy-v2-2027-01-02.md §11).
// JSIR jazz standard recordings (184 intros of 267 recordings, CC BY-SA 4.0) and
// Harmonix Set western pop tracks (781 intros of 912 tracks, CC BY 4.0):
//   ≤4 bars: 46.7% jazz / 41.4% pop · 5–8: 31.0% / 35.6% · 9–16: 11.4% / 17.9%
//   >16 bars: 10.9% / 5.1% (jazz >16 mostly free or rubato intros) · median 6 bars in both.
// Score penalties are the log-ratio of each bin's share against the ≤4-bar bin,
// with an extra penalty after 16 bars so a long first section stops being intro.
// 인트로 길이 사전확률. 공개 주석(JSIR 재즈 267곡 중 인트로 184개, Harmonix
// 팝 912곡 중 인트로 781개)의 실측 분포를 마디 구간별 점수 감쇠로 옮겼다.
// 4마디 이하 대비 구간 비중의 로그비에, 16마디 초과 구간은 추가 감쇠를 둔다.
export const INTRO_LENGTH_PENALTY = [
  { maxBars: 4, penalty: 0 },    // 41–47% of intros
  { maxBars: 8, penalty: 0.35 }, // 31–36%
  { maxBars: 12, penalty: 1.6 }, // 9–12 bars: 4–12%
  { maxBars: 16, penalty: 2.3 }, // 13–16 bars: 6–7%
  { maxBars: 24, penalty: 3.8 }, // 17–24 bars: 3–7%
  { maxBars: 32, penalty: 5.5 }, // 25–32 bars: about 1%
];
// Past this length a section is not an intro candidate (longest bin ~2–3%).
// 이 길이를 넘으면 인트로 후보가 아니다(가장 긴 구간도 2~3%).
export const INTRO_MAX_BARS = 32;

// Position prior for intro. sectionIndex === 0 only means "first section heard
// in this listening session", not "song bar 1". Without other evidence the
// start prior is kept modest; songStartKnown is an optional hook for a caller
// that truly knows playback began at the start of the recording (e.g. a local
// file opened from 0:00), where the original stronger prior applies.
// 인트로의 위치 사전확률. sectionIndex === 0은 "이 듣기에서 처음 들은 구간"
// 이라는 뜻일 뿐 "곡 1마디"가 아니다. 다른 근거가 없을 때는 시작 사전확률을
// 낮게 둔다. songStartKnown은 재생이 정말 녹음의 처음(0:00)에서 시작했음을
// 아는 호출자(로컬 파일을 처음부터 재생한 경우 등)를 위한 선택 항목이다.
export const INTRO_START_PRIOR_UNKNOWN = 1.75;
export const INTRO_START_PRIOR_KNOWN = 2.2;
export const INTRO_LATER_PRIOR = -2.5;

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);

/**
 * Score penalty for an intro of `bars` bars, from INTRO_LENGTH_PENALTY.
 * Infinity means the section is too long to be an intro candidate.
 * 마디 수에 따른 인트로 점수 감쇠. Infinity는 인트로 후보에서 제외한다는 뜻이다.
 */
export function introLengthPenalty(bars) {
  if (!(bars > 0) || bars > INTRO_MAX_BARS) return Infinity;
  const bin = INTRO_LENGTH_PENALTY.find(({ maxBars }) => bars <= maxBars);
  return bin ? bin.penalty : Infinity;
}

/**
 * Aggregates finished-bar features into section features. Energy bands are
 * [low, mid, high] shares; brightness and mid share proxy arrangement density
 * and lead presence until stem features exist.
 * 끝난 마디 특징을 섹션 특징으로 모은다. 에너지 대역은 [저, 중, 고] 비중이며,
 * 밝기와 중역 비중은 스템 특징이 생기기 전까지 편곡 밀도와 리드 존재의 대리값이다.
 */
export function sectionFeatures(bars) {
  if (!bars.length) return null;
  const brightness = bars.map((bar) => bar.energy[2]);
  const half = Math.max(1, Math.floor(bars.length / 2));
  return {
    bars: bars.length,
    brightness: mean(brightness),
    midShare: mean(bars.map((bar) => bar.energy[1])),
    accent: mean(bars.map((bar) => bar.accent ?? 0)),
    // Energy trend across the section: pre-chorus rises, outro falls.
    // 섹션 안 에너지 추세: 프리코러스는 오르고 아웃트로는 내린다.
    rise: mean(brightness.slice(half)) - mean(brightness.slice(0, half)),
  };
}

/**
 * Scores the six functions for one section.
 *
 * context: {
 *   sectionIndex,     // 0 for the first heard section (not necessarily song bar 1)
 *   repeat,           // 0..1 similarity to the most similar earlier section
 *   seenChorus,       // an earlier section was labeled chorus
 *   previousLabel,    // label of the previous section, or null
 *   songStartKnown,   // optional: true only when playback really started at the song start
 * }
 * 한 섹션의 여섯 기능을 점수화한다.
 */
export function labelSection(features, context = {}) {
  if (!features) return { label: null, confidence: 0, probabilities: {} };
  const { sectionIndex = 0, repeat = 0, seenChorus = false, previousLabel = null,
    songStartKnown = false } = context;
  const { bars, brightness, midShare, accent, rise } = features;
  const energy = clamp01(brightness * 1.6 + accent * 0.5);
  const short = bars <= 4 ? 1 : bars <= 8 ? 0.6 : 0.2;
  const long = bars >= 8 ? 1 : bars >= 6 ? 0.6 : 0.25;

  // Intro: weak start position prior + quiet/sparse arrangement cues (low
  // energy, low lead presence, ramp-up) - repetition - length decay. A first
  // section that is loud or long therefore falls to verse/chorus or null
  // instead of being called intro ("no intro" songs and mid-song entries).
  // 인트로: 약한 시작 위치 사전확률 + 조용·성긴 편곡 단서(낮은 에너지, 낮은
  // 리드 존재, 고조) - 반복 - 길이 감쇠. 시끄럽거나 긴 첫 구간은 인트로 대신
  // 벌스·코러스 또는 null로 간다(무인트로 곡·중간 진입).
  const lengthPenalty = introLengthPenalty(bars);
  const startPrior = sectionIndex === 0
    ? (songStartKnown ? INTRO_START_PRIOR_KNOWN : INTRO_START_PRIOR_UNKNOWN)
    : INTRO_LATER_PRIOR;

  const scores = {
    intro: Number.isFinite(lengthPenalty)
      ? startPrior - lengthPenalty + (1 - energy) ** 2 * 2.4
        + clamp01(rise * 3) * 0.4 - repeat - midShare * 0.5
      : -Infinity,
    // Narrative section: moderate energy, repeats with variation.
    // 서사 구간: 중간 에너지, 변주하며 반복.
    verse: (sectionIndex > 0 ? 0.7 : -0.5) + long + (1 - Math.abs(energy - 0.45)) * 1.1
      + repeat * 0.8 + (previousLabel === "intro" ? 0.8 : 0),
    // Short build before the chorus: rising energy is the tell.
    // 코러스 앞의 짧은 고조: 에너지 상승이 신호다.
    prechorus: short * 1.1 + clamp01(rise * 4 + 0.3) * 1.4 + energy * 0.5
      + (previousLabel === "verse" ? 0.7 : 0) - (sectionIndex === 0 ? 1.5 : 0),
    // The hook: strongest repeat at the highest energy. A first section is no
    // longer penalized here: songs without an intro can open on the chorus
    // (13.2% no intro, 21% start on chorus in 2014–2015 Billboard Hot 100) and
    // a mid-song entry can land on one.
    // 훅: 가장 높은 에너지에서 가장 강하게 반복. 첫 구간 감점은 없앴다:
    // 무인트로 곡이 코러스로 시작할 수 있고(2014~15 빌보드 13.2% 무인트로,
    // 21% 코러스 시작), 중간 진입도 코러스에 닿을 수 있기 때문이다.
    chorus: repeat * 2.0 + energy * 1.6 + long * 0.7
      + (previousLabel === "prechorus" ? 0.8 : 0),
    // One-off contrast after a chorus exists.
    // 코러스가 나온 뒤 한 번만 등장하는 대비 구간.
    bridge: (seenChorus ? 1.0 : -1.2) + (1 - repeat) * 1.3 + short * 0.5
      + Math.abs(energy - 0.5) * 0.8,
    // Falling energy late in the song; only ever provisional live, because
    // the end is not known until it happens.
    // 곡 후반의 에너지 하락. 끝은 일어나기 전에는 알 수 없어 라이브에서는
    // 언제나 잠정이다.
    outro: (sectionIndex >= 3 ? 0.7 : -1.0) + clamp01(-rise * 4 + 0.2) * 1.2
      + (1 - energy) * 0.9 + (previousLabel === "chorus" ? 0.4 : 0),
  };
  // Lead presence proxy nudges vocal sections over instrumental ones.
  // 리드 존재 대리값이 보컬 구간을 연주 구간보다 살짝 앞세운다.
  scores.verse += midShare * 0.4;
  scores.chorus += midShare * 0.4;

  const weights = SECTION_LABELS.map((label) => Math.exp(scores[label]));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const probabilities = {};
  SECTION_LABELS.forEach((label, i) => {
    probabilities[label] = Math.round(weights[i] / total * 1000) / 1000;
  });
  const top = SECTION_LABELS.reduce((best, label) =>
    probabilities[label] > probabilities[best] ? label : best, SECTION_LABELS[0]);
  const confidence = probabilities[top];
  const threshold = top === "intro" ? INTRO_CONFIDENCE_THRESHOLD : LABEL_CONFIDENCE_THRESHOLD;
  return {
    label: confidence >= threshold ? top : null,
    confidence,
    probabilities,
  };
}
