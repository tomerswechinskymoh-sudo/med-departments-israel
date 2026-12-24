import assert from "node:assert/strict";
import test from "node:test";
import {
  districts, nationalGrowth, regionalCounts, regionalLevel, regionalLevels, specialties, type Specialty,
} from "../../src/app/residency-planning/planning";

function rate(overrides: Partial<Specialty["byDistrict"]>) {
  return nationalGrowth({
    name: "Example",
    byDistrict: { north: "E", haifa: "E", center: "E", jerusalem: "E", south: "E", ...overrides },
  });
}

test("a specific national rate resolves combined district entries regardless of order", () => {
  assert.equal(rate({ south: "B" }), "מתון");
  assert.equal(rate({ north: "C" }), "קל");
  assert.equal(rate({}), "מתון או קל");
  assert.equal(rate({ north: "B", south: "C" }), null);
  assert.equal(rate({ north: "D" }), null);
});

test("the district table yields one compatible national label per specialty", () => {
  for (const item of specialties) assert.ok(nationalGrowth(item), item.name);
  assert.deepEqual(specialties.filter((item) => nationalGrowth(item) === "מתון או קל")
    .map((item) => item.name), ["אורתופדיה"]);
  const radiology = specialties.find((item) => item.name === "רדיולוגיה אבחנתית");
  assert.ok(radiology);
  assert.equal(nationalGrowth(radiology), "מואץ");
});

test("regional support groups follow the approved mapping independently of national growth", () => {
  assert.deepEqual(regionalLevel, {
    A: "significant", B: "significant", C: "moderate", D: "limited", E: "limited",
  });
  assert.deepEqual(regionalLevels, ["significant", "moderate", "limited"]);
});

test("every district accounts for all specialties including empty levels", () => {
  const expected = {
    north: [16, 5, 4],
    haifa: [3, 0, 22],
    center: [6, 0, 19],
    jerusalem: [16, 1, 8],
    south: [19, 5, 1],
  };
  for (const { id } of districts) {
    const counts = regionalCounts(id);
    assert.deepEqual(regionalLevels.map((level) => counts[level]), expected[id], id);
    assert.equal(Object.values(counts).reduce((sum, count) => sum + count, 0), specialties.length);
  }
});
