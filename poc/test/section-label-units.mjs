import assert from "node:assert/strict";
import { labelSection, sectionFeatures, SECTION_LABELS, introLengthPenalty,
  INTRO_CONFIDENCE_THRESHOLD, INTRO_MAX_BARS } from "../src/engine/section-label.js";
import { PhraseEstimator } from "../src/engine/form-estimator.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const features = (overrides = {}) => ({
  bars: 8, brightness: 0.2, midShare: 0.4, accent: 0.25, rise: 0, ...overrides,
});

test("first quiet short section is intro", () => {
  const result = labelSection(features({ bars: 4, brightness: 0.1, accent: 0.15 }),
    { sectionIndex: 0, repeat: 0 });
  assert.equal(result.label, "intro");
});

test("repeated high-energy section is chorus", () => {
  const result = labelSection(features({ brightness: 0.45, accent: 0.5 }),
    { sectionIndex: 3, repeat: 0.95, seenChorus: true, previousLabel: "prechorus" });
  assert.equal(result.label, "chorus");
  assert.ok(result.confidence >= 0.42);
});

test("moderate section after intro is verse", () => {
  const result = labelSection(features({ brightness: 0.18 }),
    { sectionIndex: 1, repeat: 0.5, previousLabel: "intro" });
  assert.equal(result.label, "verse");
});

test("short rising section after verse leans prechorus", () => {
  const result = labelSection(features({ bars: 4, brightness: 0.3, rise: 0.18 }),
    { sectionIndex: 2, repeat: 0.3, previousLabel: "verse" });
  assert.equal(result.label, "prechorus");
});

test("unique contrast section after chorus leans bridge", () => {
  const result = labelSection(features({ bars: 4, brightness: 0.08, accent: 0.1 }),
    { sectionIndex: 5, repeat: 0.15, seenChorus: true, previousLabel: "chorus" });
  assert.equal(result.label, "bridge");
});

test("probabilities cover all labels and sum to about one", () => {
  const result = labelSection(features(), { sectionIndex: 2, repeat: 0.5 });
  assert.deepEqual(Object.keys(result.probabilities).sort(), [...SECTION_LABELS].sort());
  const total = Object.values(result.probabilities).reduce((sum, value) => sum + value, 0);
  assert.ok(Math.abs(total - 1) < 0.01, String(total));
});

test("sectionFeatures aggregates brightness and rise", () => {
  const bars = Array.from({ length: 8 }, (_, i) => ({
    energy: [0.4, 0.4, i < 4 ? 0.1 : 0.3], accent: 0.25,
  }));
  const result = sectionFeatures(bars);
  assert.equal(result.bars, 8);
  assert.ok(Math.abs(result.brightness - 0.2) < 1e-9);
  assert.ok(Math.abs(result.rise - 0.2) < 1e-9);
});

function featureBar(index, root, energy = [0.4, 0.4, 0.2], accent = 0.25) {
  const chroma = new Array(12).fill(0.01);
  chroma[root % 12] = 1;
  chroma[(root + 7) % 12] = 0.5;
  return { index, chroma, pitch: chroma, energy, accent };
}

test("estimator labels sections across confirmed boundaries", () => {
  const estimator = new PhraseEstimator();
  let result;
  // Quiet intro, then a contrasting brighter section on the 8-bar grid.
  for (let bar = 0; bar < 8; bar++) result = estimator.add(featureBar(bar, 0, [0.5, 0.4, 0.1], 0.15));
  assert.equal(result.sectionLabel.label, "intro", JSON.stringify(result.sectionLabel));
  for (let bar = 8; bar < 16; bar++) {
    result = estimator.add(featureBar(bar, 6, [0.15, 0.35, 0.5], 0.6));
  }
  assert.ok(result.sectionLabel, "label present after boundary");
  assert.equal(result.sectionLabel.sectionIndex, 1);
  assert.ok(result.sectionLabel.barsInSection >= 1);
});

test("intro length penalty decays and excludes sections over 32 bars", () => {
  assert.equal(introLengthPenalty(4), 0);
  assert.ok(introLengthPenalty(8) > introLengthPenalty(4));
  assert.ok(introLengthPenalty(12) > introLengthPenalty(8));
  assert.ok(introLengthPenalty(16) > introLengthPenalty(12));
  assert.ok(introLengthPenalty(17) > introLengthPenalty(16));
  assert.ok(introLengthPenalty(INTRO_MAX_BARS) > introLengthPenalty(17));
  assert.equal(introLengthPenalty(INTRO_MAX_BARS + 1), Infinity);
  assert.equal(introLengthPenalty(0), Infinity);
});

test("4-bar and 8-bar quiet swing intros are labeled intro", () => {
  for (const bars of [4, 8]) {
    const result = labelSection(features({ bars, brightness: 0.12, accent: 0.2, midShare: 0.25 }),
      { sectionIndex: 0, repeat: 0 });
    assert.equal(result.label, "intro", `${bars} bars: ${JSON.stringify(result)}`);
    assert.ok(result.confidence >= INTRO_CONFIDENCE_THRESHOLD);
  }
});

test("no-intro song: loud opening is chorus, not intro", () => {
  const result = labelSection(features({ bars: 8, brightness: 0.5, accent: 0.5, midShare: 0.5 }),
    { sectionIndex: 0, repeat: 0 });
  assert.equal(result.label, "chorus");
  assert.ok(result.probabilities.intro < 0.2, String(result.probabilities.intro));
});

test("mid-song entry with high energy is chorus, not intro", () => {
  const result = labelSection(features({ bars: 8, brightness: 0.45, accent: 0.45, midShare: 0.5 }),
    { sectionIndex: 0, repeat: 0 });
  assert.equal(result.label, "chorus");
  assert.ok(result.probabilities.intro < 0.2, String(result.probabilities.intro));
});

test("ambiguous first section falls back to null instead of forcing intro", () => {
  const result = labelSection(features({ bars: 4, brightness: 0.2, accent: 0.36 }),
    { sectionIndex: 0, repeat: 0 });
  assert.ok(result.probabilities.intro > result.probabilities.verse, JSON.stringify(result.probabilities));
  assert.ok(result.confidence < INTRO_CONFIDENCE_THRESHOLD);
  assert.equal(result.label, null);
});

test("first sections longer than 8 bars drop intro without strong evidence", () => {
  for (const bars of [9, 12, 16, 17, 24, 32, 33]) {
    const result = labelSection(features({ bars, brightness: 0.1, accent: 0.15 }),
      { sectionIndex: 0, repeat: 0 });
    assert.notEqual(result.label, "intro", `${bars} bars: ${JSON.stringify(result)}`);
    assert.ok(result.probabilities.intro <= 0.27, `${bars} bars intro P=${result.probabilities.intro}`);
  }
});

test("songStartKnown restores the stronger start prior", () => {
  const quiet = { bars: 4, brightness: 0.1, accent: 0.15, midShare: 0.3 };
  const unknown = labelSection(features(quiet), { sectionIndex: 0, repeat: 0 });
  const known = labelSection(features(quiet), { sectionIndex: 0, repeat: 0, songStartKnown: true });
  assert.equal(known.label, "intro");
  assert.ok(known.confidence > unknown.confidence);
});

test("estimator stops calling a long quiet opening intro after 8 bars", () => {
  const estimator = new PhraseEstimator();
  let result;
  let atEight = null;
  for (let bar = 0; bar < 24; bar++) {
    result = estimator.add(featureBar(bar, 0, [0.5, 0.4, 0.1], 0.15));
    if (bar === 7) atEight = result.sectionLabel.label;
  }
  assert.equal(atEight, "intro");
  assert.notEqual(result.sectionLabel.label, "intro");
});

test("estimator labels a loud no-intro opening as chorus, never intro", () => {
  const estimator = new PhraseEstimator();
  let result;
  for (let bar = 0; bar < 16; bar++) {
    result = estimator.add(featureBar(bar, bar % 8, [0.15, 0.35, 0.5], 0.6));
    assert.notEqual(result.sectionLabel?.label ?? null, "intro", `bar ${bar + 1}`);
  }
  assert.equal(result.sectionLabel.label, "chorus");
});

test("estimator keeps mid-song entry with changing harmony away from intro", () => {
  const estimator = new PhraseEstimator();
  let result;
  const roots = [0, 5, 2, 7, 9, 4, 11, 6];
  for (let bar = 0; bar < 12; bar++) {
    result = estimator.add(featureBar(bar, roots[bar % roots.length], [0.15, 0.35, 0.5], 0.55));
    assert.notEqual(result.sectionLabel?.label ?? null, "intro", `bar ${bar + 1}`);
  }
});

console.log(`\n${passed} section label tests passed`);
