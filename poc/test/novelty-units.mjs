import assert from "node:assert/strict";
import { selfSimilarity, checkerboardNovelty, causalNovelty } from "../src/engine/novelty.js";
import { scoreBoundaries } from "../eval/score.mjs";

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok - ${name}`); };

// Bars are section letters; similarity is 1 within a section, 0 across.
// 마디는 섹션 문자로 두고, 유사도는 섹션 안 1, 섹션 간 0으로 둔다.
const sim = (a, b) => (a === b ? 1 : 0);
const aaba = [..."AAAAAAAA", ..."AAAAAAAA", ..."BBBBBBBB", ..."AAAAAAAA"];

test("checkerboard novelty peaks at section starts", () => {
  const novelty = checkerboardNovelty(selfSimilarity(aaba, sim), 4);
  assert.ok(novelty[16] > 0.9, JSON.stringify(novelty));
  assert.ok(novelty[24] > 0.9);
  assert.ok(novelty[8] < 0.1, "repeated A is not a boundary");
  assert.ok(novelty[12] < 0.5);
});

test("checkerboard needs future bars: ends return 0", () => {
  const novelty = checkerboardNovelty(selfSimilarity(aaba, sim), 4);
  assert.equal(novelty[0], 0);
  assert.equal(novelty.at(-1), 0);
});

test("causal novelty ignores one varied bar inside a section", () => {
  const varied = [..."AAAA", "B"];
  const sustained = [..."AAAA", ..."BBBB"];
  assert.ok(causalNovelty(varied, sim) > 0.9);
  // Once the new section fills the window it stops being novel.
  // 새 섹션이 창을 채우면 더 이상 새롭지 않다.
  assert.equal(causalNovelty([...sustained, "B"], sim), 0);
  assert.equal(causalNovelty(["A"], sim), 0);
});

test("causal novelty is graded by resemblance to the window", () => {
  const bars = [0, 0, 0, 0, 1];
  const graded = (a, b) => 1 - Math.abs(a - b) * 0.5;
  assert.equal(causalNovelty(bars, graded), 0.5);
});

test("boundary scoring: ±1 bar hits, duplicates are false positives", () => {
  const score = scoreBoundaries([8, 16, 24], [8, 17, 17, 30], 1);
  assert.equal(score.hits, 2);
  assert.equal(score.precision, 0.5);
  assert.ok(Math.abs(score.recall - 2 / 3) < 1e-9);
  const exact = scoreBoundaries([8, 16], [8, 16], 0);
  assert.equal(exact.f1, 1);
});

test("boundary scoring maximizes hits for adjacent boundaries regardless of input order", () => {
  assert.equal(scoreBoundaries([5, 4], [4, 3], 1).hits, 2);
  assert.equal(scoreBoundaries([8, 9, 10], [7, 8, 9], 1).hits, 3);
  assert.equal(scoreBoundaries([4, 5], [4, 4], 1).hits, 1);
});

console.log(`\n${passed} novelty tests passed`);
