import assert from "node:assert/strict";
import { labelSection, sectionFeatures, SECTION_LABELS } from "../src/engine/section-label.js";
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



test("intro expires as bars heard pass 8 and is impossible past 16", () => {
  const quiet = { brightness: 0.1, accent: 0.15 };
  const at4 = labelSection(features({ bars: 4, ...quiet }), { sectionIndex: 0, repeat: 0 });
  assert.equal(at4.label, "intro");
  const at12 = labelSection(features({ bars: 12, ...quiet }), { sectionIndex: 0, repeat: 0 });
  assert.notEqual(at12.label, "intro", JSON.stringify(at12.probabilities));
  const at20 = labelSection(features({ bars: 20, ...quiet }), { sectionIndex: 0, repeat: 0 });
  assert.ok(at20.probabilities.intro < 0.01, JSON.stringify(at20.probabilities));
  assert.notEqual(at20.label, "intro");
});

test("joining mid-song: first heard section can be verse or chorus, not intro", () => {
  const loud = labelSection(features({ bars: 8, brightness: 0.45, accent: 0.5 }),
    { sectionIndex: 0, repeat: 0 });
  assert.notEqual(loud.label, "intro", JSON.stringify(loud.probabilities));
  const longQuiet = labelSection(features({ bars: 16, brightness: 0.15 }),
    { sectionIndex: 0, repeat: 0 });
  assert.equal(longQuiet.label, "verse", JSON.stringify(longQuiet.probabilities));
});

console.log(`\n${passed} section label tests passed`);
