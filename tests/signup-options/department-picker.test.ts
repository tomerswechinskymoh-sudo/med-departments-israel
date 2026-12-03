import test from "node:test";
import assert from "node:assert/strict";
import { getDepartmentPickerOptions } from "../../src/lib/department-picker";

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
const row = (id: string, institutionIndex: number, specialty: string) => Object.freeze({
  id, name: id, institution: institutions[institutionIndex], specialty: { id: specialty }
});
const departments = [
  row("beilinson-internal-a", 0, "internal"), row("beilinson-internal-b", 0, "internal"),
  row("hasharon-internal-a", 1, "internal"), row("rabin-internal", 2, "internal"),
  row("rabin-eyes", 2, "eyes"), row("beilinson-surgery", 0, "surgery"),
  row("hasharon-neurology", 1, "neurology"), row("lev-psychiatry", 3, "psychiatry")
];
const ids = (index: number) => getDepartmentPickerOptions(departments, institutions[index]).map(d => d.id);

test("Beilinson retains its own internal wards and adds only missing specialties", () => {
  assert.deepEqual(ids(0), ["beilinson-internal-a", "beilinson-internal-b", "rabin-eyes", "beilinson-surgery", "hasharon-neurology"]);
});

test("local specialty precedence works in all three directions", () => {
  assert.deepEqual(ids(1), ["hasharon-internal-a", "rabin-eyes", "beilinson-surgery", "hasharon-neurology"]);
  assert.deepEqual(ids(2), ["rabin-internal", "rabin-eyes", "beilinson-surgery", "hasharon-neurology"]);
});

test("a newly available local specialty immediately supersedes borrowed choices", () => {
  const localEye = row("beilinson-eyes", 0, "eyes");
  const result = getDepartmentPickerOptions([...departments, localEye], institutions[0]);
  assert(result.includes(localEye));
  assert(!result.some(d => d.id === "rabin-eyes"));
});

test("original records and all local wards are preserved regardless of source order", () => {
  const original = structuredClone(departments);
  const result = getDepartmentPickerOptions([...departments].reverse(), institutions[0]);
  assert.deepEqual(result.map(d => d.id).sort(), ids(0).sort());
  result.forEach(d => assert(departments.includes(d)));
  assert.deepEqual(departments, original);
});

test("all other institutions, including Lev Hasharon, Geha and Schneider, retain exact filtering", () => {
  const all = [...departments, ...institutions.slice(4).map((_, i) => row(`other-${i}`, i + 4, "eyes"))];
  for (const selected of institutions.slice(3)) {
    assert.deepEqual(getDepartmentPickerOptions(all, selected), all.filter(d => d.institution.id === selected.id));
  }
  assert.deepEqual(getDepartmentPickerOptions(all, undefined), []);
  assert.deepEqual(getDepartmentPickerOptions(all, { id: "other-rabin", name: "מרפאת רבין", type: "HOSPITAL" }), []);
  assert.deepEqual(getDepartmentPickerOptions(all, { ...institutions[2], id: "hmo-rabin", type: "HMO" }), []);
});
