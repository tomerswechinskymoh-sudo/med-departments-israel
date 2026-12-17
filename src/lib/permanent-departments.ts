import { editableMetricDefinitions } from '@/lib/department-editor-fields';
// Explicit additions requested by the site owner. Reuse existing department IDs
// so links, reviews and editor grants remain attached to the same departments.
export const PERMANENT_DEPARTMENTS = [
  { id: 'cmpnie1sg031h11de184qmwsu', hospital: 'מרכז רפואי ברוך פדה פוריה', specialty: 'קרדיולוגיה', hospitalAliases: /פוריה|^(?:מרכזרפואיצפון|המרכזהרפואיצפון)$/ },
  { id: 'cmoelxhe20020nc0rfqlf8yq7', hospital: 'המרכז הרפואי האוניברסיטאי סורוקה', specialty: 'רפואה פיזיקלית ושיקום', hospitalAliases: /סורוקה/ },
  {
    id: 'cmpnieqli097s11deopvjp1n0',
    hospital: 'מרכז רפואי שיבא',
    specialty: 'קרדיולוגיה',
    hospitalAliases: /^(?:שיבא|תלהשומר|המרכזהרפואיעשחייםשיבאתלהשומר|שיבאתלהשומר|sheba|telhashomer)$/i,
  },
] as const;
export const PERMANENT_DEPARTMENT_IDS = PERMANENT_DEPARTMENTS.map(row => row.id);
export const PERMANENT_MISSING_DETAILS = 'נתוני המחלקה לא סופקו. מנהל המחלקה מוזמן להיכנס ולעדכן.';
export const NATIONAL_WAITING_KEYS = ['זמן_המתנה_חציוני_לתקן', 'medianWaitingTime'];
export function isPermanentDepartment(id?: string | null) { return Boolean(id && PERMANENT_DEPARTMENT_IDS.includes(id as typeof PERMANENT_DEPARTMENT_IDS[number])); }
const normalize = (s: string) => s.normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu, '');
export function permanentDepartmentForCsv(hospital: string, specialty: string, subDepartment: string) {
  if (subDepartment && normalize(subDepartment) !== normalize(specialty)) return null;
  const name = normalize(hospital), field = normalize(specialty);
  return PERMANENT_DEPARTMENTS.find(row => normalize(row.specialty) === field &&
    (normalize(row.hospital) === name || row.hospitalAliases.test(name))) ?? null;
}
type WaitingMetric = { metricKey: string; value: number | null; rawValue?: string | null };

export function nationalWaitingMedian(metrics: WaitingMetric[], { includeScopeLabel = true } = {}) {
  const metric = metrics.find(row => NATIONAL_WAITING_KEYS.includes(row.metricKey));
  const value = metric?.value ?? (metric?.rawValue && /^\d+(?:\.\d+)?$/.test(metric.rawValue.trim()) ? Number(metric.rawValue) : null);
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const duration = `${new Intl.NumberFormat('he-IL', { maximumFractionDigits: 1 }).format(value)} חודשים`;
  return includeScopeLabel ? `${duration} (חציון ארצי לתחום)` : duration;
}

export const permanentDepartmentDataSelect = {
  dataSourceNotes: true,
  fieldOverrides: { select: { fieldKey: true, value: true } },
} as const;
// Keep the source records intact. Until details are supplied, publish only the
// fields actually saved by a department editor, plus the labelled national median.
export function permanentDepartmentDisplay<T extends { id?: string; dataSourceNotes?: string | null }>(department: T): T {
  if (!isPermanentDepartment(department.id) || department.dataSourceNotes !== PERMANENT_MISSING_DETAILS) return department;
  const data = department as T & { fieldOverrides?: { fieldKey: string; value: unknown }[]; metrics?: { metricKey: string }[] };
  const values: Record<string, unknown> = {
    shortSummary: PERMANENT_MISSING_DETAILS, about: PERMANENT_MISSING_DETAILS, practicalInfo: 'הנתון לא סופק',
    residentsCount: null, medianResidencyLength: null, shlavAlephPassRate: null, shlavBetPassRate: null,
    newResidentsThisYear: null, expectedGraduatesThisYear: null, genderBalance: null, perks: null,
    candidatePreferences: null, educationLocationBreakdown: null, contactName: null,
    publicContactEmail: null, publicContactPhone: null, applicationUrl: null, dataLastUpdated: null,
  };
  const overrides = data.fieldOverrides ?? [];
  for (const row of overrides) if (row.fieldKey in values) values[row.fieldKey] = row.value;
  const metricKeys = new Set<string>(overrides.flatMap(row => {
    const definition = editableMetricDefinitions[row.fieldKey as keyof typeof editableMetricDefinitions];
    return definition ? [definition.key, ...definition.aliases] : [];
  }));
  const result = { ...department } as Record<string, unknown>;
  for (const [key, value] of Object.entries(values)) if (key in department) result[key] = value;
  if (data.metrics) result.metrics = data.metrics.filter(metric => metricKeys.has(metric.metricKey));
  for (const key of ['heads', 'externalMetrics', 'externalPeople', 'yearlyMetrics', 'researchMetrics', 'residencyOpenings', 'researchOpportunities']) if (key in department) result[key] = [];
  return result as T;
}
