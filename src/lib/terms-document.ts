import policies from "@/content/legal-policies.json";
import { TERMS_NOTICE } from "@/lib/terms-consent";

export const termsDocument = {
  ...policies.terms,
  updated: "2026-12-07",
  sections: [
    { id: "department-search", title: "תנאי שימוש במידע ובחיפוש המחלקות", paragraphs: [...TERMS_NOTICE] },
    ...policies.terms.sections,
  ],
};
