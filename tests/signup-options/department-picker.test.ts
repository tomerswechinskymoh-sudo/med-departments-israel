import test from "node:test";
import assert from "node:assert/strict";
import { matchesDepartmentPickerInstitution } from "../../src/lib/department-picker";

const institutions = [
  { id: "beilinson", name: 'ביה"ח בילינסון מרכז רפואי רבין', type: "HOSPITAL" },
  { id: "hasharon", name: 'ביה"ח השרון מרכז רפואי רבין', type: "HOSPITAL" },
  { id: "rabin", name: "מרכז רפואי רבין", type: "HOSPITAL" },
  { id: "lev", name: "לב השרון", type: "HOSPITAL" },
  { id: "geha", name: 'מרכז לבה"נ גהה', type: "HOSPITAL" },
  { id: "schneider", name: "מרכז שניידר לילדים", type: "HOSPITAL" },
  { id: "sheba", name: "מרכז רפואי שיבא", type: "HOSPITAL" },
  { id: "hmo", name: "כללית", type: "HMO" }
] as const;

test("only the three Rabin choices share departments, in every direction", () => {
  for (const [selectedIndex, selected] of institutions.entries()) {
    const actual = institutions.filter(candidate => matchesDepartmentPickerInstitution(candidate, selected));
    assert.deepEqual(actual, selectedIndex < 3 ? institutions.slice(0, 3) : [selected]);
  }
});

test("sharing choices preserves department records and does not merge equal names", () => {
  const departments = institutions.map((institution, i) => Object.freeze({ id: `department-${i}`, name: "מחלות עיניים", institution }));
  const original = structuredClone(departments);
  for (const selected of institutions.slice(0, 3)) {
    const result = departments.filter(d => matchesDepartmentPickerInstitution(d.institution, selected));
    assert.deepEqual(result.map(d => d.id), ["department-0", "department-1", "department-2"]);
    result.forEach((row, i) => assert.equal(row, departments[i]));
  }
  assert.deepEqual(departments, original);
});

test("blank selection and similarly named institutions do not broaden the catalog", () => {
  assert.equal(matchesDepartmentPickerInstitution(institutions[0], undefined), false);
  assert.equal(matchesDepartmentPickerInstitution(institutions[0], { id: "unrelated", name: "מרפאת רבין", type: "HOSPITAL" }), false);
  assert.equal(matchesDepartmentPickerInstitution(institutions[0], { ...institutions[2], type: "HMO" }), false);
});
