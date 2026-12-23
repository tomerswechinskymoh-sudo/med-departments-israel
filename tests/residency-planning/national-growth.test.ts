import assert from "node:assert/strict";
import test from "node:test";
import { nationalGrowth, specialties, type Specialty } from "../../src/app/residency-planning/planning";

function rate(overrides: Partial<Specialty["byDistrict"]>) {
  return nationalGrowth({
    name: "Example",
    byDistrict: { north: "E", haifa: "E", center: "E", jerusalem: "E", south: "E", ...overrides },
  });
}

test("a specific national rate resolves combined district entries regardless of order", () => {
  assert.equal(rate({ south: "B" }), "מתון");
  assert.equal(rate({ north: "C" }), "מבוקר");
  assert.equal(rate({}), "מתון או מבוקר");
  assert.equal(rate({ north: "B", south: "C" }), null);
  assert.equal(rate({ north: "D" }), null);
});

test("the district table yields one compatible national label per specialty", () => {
  for (const item of specialties) assert.ok(nationalGrowth(item), item.name);
  assert.deepEqual(specialties.filter((item) => nationalGrowth(item) === "מתון או מבוקר")
    .map((item) => item.name), ["אורתופדיה"]);
  const radiology = specialties.find((item) => item.name === "רדיולוגיה אבחנתית");
  assert.ok(radiology);
  assert.equal(nationalGrowth(radiology), "מואץ");
});
