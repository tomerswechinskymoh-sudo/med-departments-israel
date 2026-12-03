import {
  normalizeEffectiveHospitalText,
  RABIN_BEILINSON,
  RABIN_HASHARON,
  RABIN_MEDICAL_CENTER
} from "@/lib/effective-hospital";

type PickerInstitution = {
  id: string;
  name: string;
  type: "HOSPITAL" | "HMO";
};

// Only these three existing picker entries share department choices. This does
// not reassign a department, merge its ID, or include other nearby hospitals.
const RABIN_PICKER_INSTITUTIONS = new Set([
  RABIN_BEILINSON,
  RABIN_HASHARON,
  RABIN_MEDICAL_CENTER
]);

function matchesDepartmentPickerInstitution(
  departmentInstitution: PickerInstitution,
  selectedInstitution: PickerInstitution | null | undefined
) {
  if (!selectedInstitution) return false;
  if (departmentInstitution.id === selectedInstitution.id) return true;
  return departmentInstitution.type === "HOSPITAL" &&
    selectedInstitution.type === "HOSPITAL" &&
    RABIN_PICKER_INSTITUTIONS.has(normalizeEffectiveHospitalText(departmentInstitution.name)) &&
    RABIN_PICKER_INSTITUTIONS.has(normalizeEffectiveHospitalText(selectedInstitution.name));
}

export function getDepartmentPickerOptions<T extends {
  institution: PickerInstitution;
  specialty: { id: string };
}>(departments: readonly T[], selectedInstitution: PickerInstitution | null | undefined): T[] {
  if (!selectedInstitution) return [];

  // A local specialty is already represented, including all of its local wards.
  // Only missing specialties may be supplemented from the other Rabin entries.
  const localSpecialties = new Set(departments
    .filter(department => department.institution.id === selectedInstitution.id)
    .map(department => department.specialty.id));

  return departments.filter(department =>
    department.institution.id === selectedInstitution.id ||
    (!localSpecialties.has(department.specialty.id) &&
      matchesDepartmentPickerInstitution(department.institution, selectedInstitution))
  );
}
