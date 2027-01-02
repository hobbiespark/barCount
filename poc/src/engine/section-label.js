/**
 * Functional section labels, v1 (strategy step 3).
 *
 * Abstract repetition (A/B/C) and functional labels (intro, verse, chorus...)
 * are different tasks: verse and chorus both repeat, but differ in energy,
 * arrangement density and position. This module scores the six pop functions
 * from transparent section features and returns probabilities. Below the
 * confidence threshold the label is null: a wrong "chorus" on screen is worse
 * than no label, so callers fall back to abstract labels.
 *
 * 기능 섹션 라벨 v1(전략 3단계).
 *
 * 추상 반복(A/B/C)과 기능 라벨(인트로·벌스·코러스 등)은 다른 과제다.
 * 벌스와 코러스는 둘 다 반복되지만 에너지·편곡 밀도·위치가 다르다.
 * 이 모듈은 투명한 섹션 특징으로 대중가요 여섯 기능을 점수화해 확률을
 * 돌려준다. 확신 문턱 아래에서는 라벨이 null이다. 틀린 "코러스" 표시는
 * 없는 것보다 나쁘므로, 호출자는 추상 라벨로 후퇴한다.
 */

export const SECTION_LABELS = ["intro", "verse", "prechorus", "chorus", "bridge", "outro"];

// Below this top probability, no functional label is shown.
// 이 확률 아래에서는 기능 라벨을 보여 주지 않는다.
export const LABEL_CONFIDENCE_THRESHOLD = 0.42;

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);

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
 *   sectionIndex,   // 0 for the first heard section
 *   repeat,         // 0..1 similarity to the most similar earlier section
 *   seenChorus,     // an earlier section was labeled chorus
 *   previousLabel,  // label of the previous section, or null
 * }
 * 한 섹션의 여섯 기능을 점수화한다.
 */
export function labelSection(features, context = {}) {
  if (!features) return { label: null, confidence: 0, probabilities: {} };
  const { sectionIndex = 0, repeat = 0, seenChorus = false, previousLabel = null } = context;
  const { bars, brightness, midShare, accent, rise } = features;
  const energy = clamp01(brightness * 1.6 + accent * 0.5);
  const short = bars <= 4 ? 1 : bars <= 8 ? 0.6 : 0.2;
  const long = bars >= 8 ? 1 : bars >= 6 ? 0.6 : 0.25;

  // Intro is optional and short. Pop intros run 0-4 bars on singles and
  // 2-8 generally; jazz small-group intros are 4-8 bars (last bars of the
  // form, a vamp), big-band arrangements may reach 8-16, and plenty of
  // performances have no intro at all (count-in, bell note, straight into
  // the head or verse). Listening may also start mid-song, so the first
  // heard section is not necessarily the song's first. Intro plausibility
  // therefore expires with bars heard in the section: strong up to 4,
  // possible to 8, exceptional to 16, impossible beyond.
  // 인트로는 선택 사항이고 짧다. 팝은 싱글 0~4마디, 보통 2~8마디,
  // 재즈 소편성은 4~8마디(폼의 마지막 마디나 뱀프), 빅밴드 편곡은
  // 8~16마디까지 갈 수 있으며, 카운트인·벨 노트·헤드 직행처럼 인트로가
  // 아예 없는 연주도 흔하다. 듣기 시작이 곡 중간일 수도 있어 처음 들은
  // 섹션이 곡의 첫 섹션이라는 보장도 없다. 그래서 인트로 가능성은 들은
  // 마디 수와 함께 만료된다: 4마디까지 강하고, 8마디까지 가능,
  // 16마디까지 예외적, 그 이상은 불가능하다.
  const introWindow = bars <= 4 ? 2.2 : bars <= 8 ? 1.1 : bars <= 16 ? -1.6 : -6;
  const scores = {
    intro: (sectionIndex === 0 ? introWindow : -6) + short + (1 - energy) * 1.2 - repeat,
    // Narrative section: moderate energy, repeats with variation.
    // 서사 구간: 중간 에너지, 변주하며 반복.
    verse: (sectionIndex > 0 ? 0.7 : 0.2) + long + (1 - Math.abs(energy - 0.45)) * 1.1
      + repeat * 0.8 + (previousLabel === "intro" ? 0.8 : 0),
    // Short build before the chorus: rising energy is the tell.
    // 코러스 앞의 짧은 고조: 에너지 상승이 신호다.
    prechorus: short * 1.1 + clamp01(rise * 4 + 0.3) * 1.4 + energy * 0.5
      + (previousLabel === "verse" ? 0.7 : 0) - (sectionIndex === 0 ? 1.5 : 0),
    // The hook: strongest repeat at the highest energy.
    // 훅: 가장 높은 에너지에서 가장 강하게 반복.
    chorus: repeat * 2.0 + energy * 1.6 + long * 0.7
      + (previousLabel === "prechorus" ? 0.8 : 0) - (sectionIndex === 0 ? 0.3 : 0),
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
  return {
    label: confidence >= LABEL_CONFIDENCE_THRESHOLD ? top : null,
    confidence,
    probabilities,
  };
}
