export const districts = [
  { id: "north", label: "צפון", location: "בצפון" },
  { id: "haifa", label: "חיפה", location: "בחיפה" },
  { id: "center", label: "תל אביב והמרכז", location: "בתל אביב ובמרכז" },
  { id: "jerusalem", label: "ירושלים", location: "בירושלים" },
  { id: "south", label: "דרום", location: "בדרום" },
] as const;
export type District = (typeof districts)[number]["id"];

// E combines two growth rates. Keep each district's original code intact.
export const baskets = {
  A: { name: "א", growth: "מואץ", reinforce: true },
  B: { name: "ב", growth: "מתון", reinforce: true },
  C: { name: "ג", growth: "מבוקר", reinforce: true },
  D: { name: "ד", growth: "מואץ", reinforce: false },
  E: { name: "ה", growth: "מתון או מבוקר", reinforce: false },
} as const;
export type Basket = keyof typeof baskets;
export const basketCodes = Object.keys(baskets) as Basket[];

// The approved regional tiers are independent of the national growth labels.
export const regionalLevels = ["significant", "moderate", "limited"] as const;
export type RegionalLevel = (typeof regionalLevels)[number];
export const regionalLevel: Record<Basket, RegionalLevel> = {
  A: "significant", B: "significant", C: "moderate", D: "limited", E: "limited",
};

export type Specialty = { name: string; byDistrict: Record<District, Basket> };

// Preserve the original workbook legend above and use the public labels only for display.
export const growthLabels = {
  "מואץ": "מואץ",
  "מתון": "מתון",
  "מבוקר": "קל",
  "מתון או מבוקר": "מתון או קל",
} as const;

export function nationalGrowth({ byDistrict }: Specialty) {
  // The national rate belongs to the specialty. E alone cannot distinguish B from C.
  const rates = new Set(Object.values(byDistrict).map((code) => baskets[code].growth));
  if (rates.has(baskets.B.growth) || rates.has(baskets.C.growth)) {
    rates.delete(baskets.E.growth);
  }
  const [rate] = rates;
  return rates.size === 1 ? growthLabels[rate] : null;
}

// baskets_by_district_letters.xlsx · Baskets!A2:F26, in source order.
// Tel Aviv & Center is one reporting area. The source does not specify a planning period.
export const specialties: Specialty[] = [
  { name: "אף אוזן גרון", byDistrict: { south: "B", haifa: "E", jerusalem: "B", north: "E", center: "E" } }, // ENT
  { name: "אונקולוגיה", byDistrict: { south: "A", haifa: "D", jerusalem: "A", north: "A", center: "D" } }, // Oncology
  { name: "גריאטריה", byDistrict: { south: "A", haifa: "D", jerusalem: "D", north: "A", center: "A" } }, // Geriatrics
  { name: "הרדמה", byDistrict: { south: "B", haifa: "E", jerusalem: "E", north: "B", center: "E" } }, // Anesthesia
  { name: "יילוד וגינקולוגיה", byDistrict: { south: "B", haifa: "E", jerusalem: "B", north: "B", center: "E" } }, // Obstetrics & gynecology
  { name: "כירורגיה אורולוגית", byDistrict: { south: "C", haifa: "E", jerusalem: "C", north: "C", center: "E" } }, // Urology
  { name: "אורתופדיה", byDistrict: { south: "E", haifa: "E", jerusalem: "E", north: "E", center: "E" } }, // Orthopedic surgery
  { name: "כירורגיה כללית", byDistrict: { south: "B", haifa: "E", jerusalem: "B", north: "B", center: "E" } }, // General surgery
  { name: "כירורגיה פלסטית ואסתטית", byDistrict: { south: "C", haifa: "E", jerusalem: "E", north: "C", center: "E" } }, // Plastic surgery
  { name: "כירורגיה של בית החזה", byDistrict: { south: "C", haifa: "E", jerusalem: "E", north: "C", center: "E" } }, // Thoracic surgery
  { name: "כירורגיית ילדים", byDistrict: { south: "B", haifa: "B", jerusalem: "B", north: "B", center: "B" } }, // Pediatric surgery
  { name: "כירורגיית כלי דם", byDistrict: { south: "B", haifa: "E", jerusalem: "B", north: "B", center: "B" } }, // Vascular surgery
  { name: "רפואת עור", byDistrict: { south: "B", haifa: "E", jerusalem: "B", north: "B", center: "E" } }, // Dermatology
  { name: "מחלות עיניים", byDistrict: { south: "C", haifa: "E", jerusalem: "E", north: "C", center: "E" } }, // Ophthalmology
  { name: "נוירוכירורגיה", byDistrict: { south: "C", haifa: "E", jerusalem: "E", north: "C", center: "E" } }, // Neurosurgery
  { name: "נוירולוגיה", byDistrict: { south: "A", haifa: "D", jerusalem: "A", north: "A", center: "A" } }, // Neurology
  { name: "פסיכיאטריה", byDistrict: { south: "A", haifa: "D", jerusalem: "A", north: "A", center: "D" } }, // Psychiatry
  { name: "פסיכיאטריה של הילד והמתבגר", byDistrict: { south: "A", haifa: "D", jerusalem: "A", north: "D", center: "D" } }, // Child & adolescent psychiatry
  { name: "פתולוגיה אבחנתית", byDistrict: { south: "A", haifa: "D", jerusalem: "A", north: "A", center: "D" } }, // Diagnostic pathology
  { name: "רדיולוגיה אבחנתית", byDistrict: { south: "A", haifa: "D", jerusalem: "A", north: "A", center: "D" } }, // Diagnostic radiology
  { name: "רפואה גרעינית", byDistrict: { south: "A", haifa: "D", jerusalem: "A", north: "A", center: "A" } }, // Nuclear medicine
  { name: "רפואה דחופה", byDistrict: { south: "B", haifa: "B", jerusalem: "E", north: "B", center: "E" } }, // Emergency medicine
  { name: "רפואה פיזיקלית ושיקום", byDistrict: { south: "A", haifa: "A", jerusalem: "A", north: "A", center: "D" } }, // Physical medicine & rehabilitation
  { name: "רפואה פנימית", byDistrict: { south: "B", haifa: "E", jerusalem: "B", north: "B", center: "B" } }, // Internal medicine
  { name: "רפואת ילדים", byDistrict: { south: "B", haifa: "E", jerusalem: "B", north: "E", center: "E" } }, // Pediatrics
];

export function regionalCounts(district: District) {
  const counts: Record<RegionalLevel, number> = { significant: 0, moderate: 0, limited: 0 };
  for (const { byDistrict } of specialties) {
    counts[regionalLevel[byDistrict[district]]]++;
  }
  return counts;
}
