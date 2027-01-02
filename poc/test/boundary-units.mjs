import assert from "node:assert/strict";
import { BoundaryTracker, gridWeight, shouldAutoApply, transitionEvidence } from "../src/engine/boundary.js";
import { PhraseEstimator } from "../src/engine/form-estimator.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

test("grid weight favors 8 and 4 bar boundaries over off-grid", () => {
  assert.equal(gridWeight(8), 1);
  assert.equal(gridWeight(4), 0.9);
  assert.equal(gridWeight(2), 0.55);
  assert.equal(gridWeight(3), 0.3);
  assert.equal(gridWeight(0), 0);
});

test("transition evidence stays within 0..1", () => {
  assert.equal(transitionEvidence(), 0);
  assert.equal(transitionEvidence({ novelty: 1, accent: 1, brighter: 1, bassDrop: 1 }), 1);
  assert.ok(transitionEvidence({ novelty: 0.5, accent: 0.5 }) > 0);
});

test("strong transition on the 8-bar grid confirms a boundary", () => {
  const tracker = new BoundaryTracker();
  tracker.add(0, 0);
  let snap;
  for (let bar = 1; bar < 8; bar++) snap = tracker.add(bar, 0.05);
  assert.equal(snap.confirmed, false);
  snap = tracker.add(8, 0.95);
  assert.equal(snap.confirmed, true);
  assert.equal(snap.confirmedIndex, 8);
  assert.deepEqual(snap.boundaries, [8]);
  assert.equal(snap.barsSinceBoundary, 0);
  assert.equal(snap.probability, 0);
});

test("no boundary confirms before the minimum section length", () => {
  const tracker = new BoundaryTracker();
  tracker.add(0, 0);
  let snap;
  for (let bar = 1; bar <= 3; bar++) snap = tracker.add(bar, 1);
  assert.equal(snap.confirmed, false);
  assert.deepEqual(snap.boundaries, []);
});

test("evidence accumulates across bars and decays without new evidence", () => {
  const tracker = new BoundaryTracker();
  tracker.add(0, 0);
  for (let bar = 1; bar < 4; bar++) tracker.add(bar, 0);
  const first = tracker.add(4, 0.7).probability;
  tracker.add(5, 0);
  // Same evidence again on a weaker grid point still raises the total.
  const second = tracker.add(6, 0.7).probability;
  assert.ok(second > first, `${second} > ${first}`);
  let snap;
  for (let bar = 7; bar <= 12; bar++) snap = tracker.add(bar, 0);
  assert.ok(snap.probability < second);
  assert.equal(snap.imminent, false);
});

test("imminent is reported before confirmation", () => {
  const tracker = new BoundaryTracker();
  tracker.add(0, 0);
  for (let bar = 1; bar < 8; bar++) tracker.add(bar, 0.1);
  const snap = tracker.add(8, 0.42);
  assert.equal(snap.imminent, true);
  assert.equal(snap.confirmed, false);
});

test("off-grid evidence is discounted against the same evidence on-grid", () => {
  const onGrid = new BoundaryTracker();
  onGrid.add(0, 0);
  for (let bar = 1; bar < 8; bar++) onGrid.add(bar, 0);
  const on = onGrid.add(8, 0.4).probability;
  const offGrid = new BoundaryTracker();
  offGrid.add(0, 0);
  for (let bar = 1; bar < 7; bar++) offGrid.add(bar, 0);
  const off = offGrid.add(7, 0.4).probability;
  assert.ok(on > off * 2, `${on} vs ${off}`);
});

test("a gap in bar indices resets accumulation", () => {
  const tracker = new BoundaryTracker();
  tracker.add(0, 0);
  tracker.add(8, 0.6);
  const snap = tracker.add(20, 0.9);
  assert.equal(snap.confirmed, false);
  assert.equal(snap.probability, 0);
  assert.equal(snap.barsSinceBoundary, 0);
});

function featureBar(index, root) {
  const chroma = new Array(12).fill(0.01);
  chroma[root % 12] = 1;
  chroma[(root + 7) % 12] = 0.5;
  return { index, chroma, pitch: chroma, energy: [0.4, 0.4, 0.2], accent: 0.25 };
}

test("estimator results carry boundary accumulation, including manual hold", () => {
  const estimator = new PhraseEstimator();
  let result;
  for (let bar = 0; bar < 8; bar++) result = estimator.add(featureBar(bar, 0));
  assert.ok(result.sectionBoundary, "boundary field present");
  assert.equal(result.sectionBoundary.barsSinceBoundary, 7);
  // A contrasting section starting on the 8-bar grid raises probability.
  result = estimator.add({ ...featureBar(8, 6), energy: [0.1, 0.3, 0.6], accent: 1 });
  assert.ok(result.sectionBoundary.confirmed || result.sectionBoundary.probability > 0.3, JSON.stringify(result.sectionBoundary));

  estimator.manualCorrection();
  for (let bar = 9; bar < 13; bar++) result = estimator.add(featureBar(bar, 6));
  assert.equal(result.status, "manual");
  assert.ok(result.sectionBoundary, "boundary accumulates during manual hold");
  assert.equal(result.sectionBoundary.barsSinceBoundary, 3);
});



test("auto-apply only at a boundary, never mid-cycle or while held", () => {
  const base = { status: "proposal", held: false, atBar: 40, boundary: 32, confidence: 0.9 };
  assert.equal(shouldAutoApply(base), false);
  assert.equal(shouldAutoApply({ ...base, atBar: 32 }), true);
  assert.equal(shouldAutoApply({ ...base, sectionBoundary: { confirmed: true } }), true);
  assert.equal(shouldAutoApply({ ...base, atBar: 32, held: true }), false);
  assert.equal(shouldAutoApply({ ...base, atBar: 32, status: "weak" }), false);
  assert.equal(shouldAutoApply(), false);
  // v2 gate: below 0.80 confidence never auto-applies, even on a boundary.
  assert.equal(shouldAutoApply({ ...base, atBar: 32, confidence: 0.79 }), false);
  assert.equal(shouldAutoApply({ ...base, atBar: 32, confidence: 0.8 }), true);
});

test("BC-03 toggle gates automatic switch: on applies at 0.80+, off waits for manual accept", () => {
  const base = { status: "proposal", held: false, atBar: 32, boundary: 32, confidence: 0.9 };
  // Toggle in its default state (autoSwitch = true): 0.80 and above applies at the boundary.
  assert.equal(shouldAutoApply(base, { autoSwitch: true }), true);
  assert.equal(shouldAutoApply(base), true);
  // 0.799 never applies with the switch on.
  assert.equal(shouldAutoApply({ ...base, confidence: 0.799 }, { autoSwitch: true }), false);
  assert.equal(shouldAutoApply({ ...base, atBar: 40, confidence: 0.799 }, { autoSwitch: true }), false);
  // Toggle off: even a strong candidate on a confirmed boundary does not switch by itself.
  assert.equal(shouldAutoApply(base, { autoSwitch: false }), false);
  assert.equal(shouldAutoApply({ ...base, confidence: 0.99, sectionBoundary: { confirmed: true } }, { autoSwitch: false }), false);
  assert.equal(shouldAutoApply({ ...base, held: true }, { autoSwitch: false }), false);
  // With the switch on, a confirmed section boundary still needs 0.80.
  assert.equal(shouldAutoApply({ ...base, confidence: 0.799, sectionBoundary: { confirmed: true } }, { autoSwitch: true }), false);
});

console.log(`\n${passed} boundary tests passed`);
