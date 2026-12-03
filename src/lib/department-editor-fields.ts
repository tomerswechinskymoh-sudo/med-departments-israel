import { z } from 'zod';
import { departmentAcademicSchema } from '@/lib/department-academic-metrics';
import { resolveImportedMetric } from '@/lib/imported-metric-resolver';

export const EXPECTED_OPENINGS_DISPLAY_YEAR = 2027;
export const departmentEditSchema = z.object({
  shortSummary: z.string().trim().max(600),
  about: z.string().trim().max(12000),
  contactName: z.string().trim().max(150).nullable(),
  publicContactEmail: z.string().trim().email('יש להזין כתובת דוא״ל תקינה.').max(250).nullable(),
  publicContactPhone: z.string().trim().max(80).nullable(),
  residentsCount: z.number().int().min(0).max(10000),
  seniorPhysiciansCount: z.number().finite().min(0).max(10000),
  expectedOpenings: z.string().trim().regex(/^\d+(?:\.\d+)?(?:\s*[-–]\s*\d+(?:\.\d+)?)?$/, 'יש להזין מספר או טווח, למשל 3–5.').refine(value => { const numbers = value.split(/[-–]/).map(Number); return numbers.every(n => n <= 10000) && (numbers.length === 1 || numbers[0] <= numbers[1]); }, 'הטווח אינו תקין.'),
  ...departmentAcademicSchema.shape
}).strict().partial();
export const departmentSaveSchema = z.object({ version: z.string().datetime(), changes: departmentEditSchema.refine(value => Object.keys(value).length > 0, 'לא בוצעו שינויים.') }).strict();
export const editorGrantSchema = z.object({ departmentId: z.string().min(1), active: z.boolean() }).strict();
export const committeeSchema = z.object({
  id: z.string().min(1).optional(),
  version: z.string().datetime().optional(),
  title: z.string().trim().min(3).max(150),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { const d = new Date(value + 'T00:00:00Z'); return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value; }, 'יש להזין תאריך תקין.'),
  details: z.string().trim().min(3).max(4000),
  contactInfo: z.string().trim().max(500).nullable(),
  active: z.boolean()
}).strict().refine(value => !value.id || Boolean(value.version), 'יש לרענן את נתוני הוועדה.');

export type DepartmentEdits = z.infer<typeof departmentEditSchema>;
export const editableMetricDefinitions = {
  residentsCount: { key: 'מספר_מתמחים', aliases: ['residentsCount', 'activeResidentsCount'], label: 'מספר מתמחים', unit: 'count' },
  seniorPhysiciansCount: { key: 'מספר_בכירים', aliases: ['seniorPhysiciansCount'], label: 'מספר בכירים ממוצע', unit: 'count' },
  // Preserve the original data key; the owner requested a display-year change only.
  expectedOpenings: { key: 'צפי תקנים חדשים ב2026', aliases: ['expectedOpenings2026', 'צפי משרות חדשות ב2026'], label: 'תקנים צפויים ב־2027', unit: 'count' },
  professorsAmongSeniors: { key: 'professorsAmongSeniors', aliases: [], label: 'שיעור פרופסורים מתוך הבכירים', unit: '%' },
  departmentBoardPassA: { key: 'departmentBoardPassA', aliases: [], label: 'מעבר שלב א׳ במחלקה', unit: '%' },
  departmentBoardPassB: { key: 'departmentBoardPassB', aliases: [], label: 'מעבר שלב ב׳ במחלקה', unit: '%' }
} as const;
export function editorMetricValue(metrics: { metricKey: string; value: number | null; rawValue?: string | null }[], key: keyof typeof editableMetricDefinitions) {
  const definition = editableMetricDefinitions[key];
  const metric = resolveImportedMetric(metrics, definition.key, { aliases: [...definition.aliases] });
  return key === 'expectedOpenings' ? metric?.rawValue ?? metric?.value?.toString() ?? '' : metric?.value ?? null;
}
export function isEditorSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  return Boolean(origin && origin === new URL(request.url).origin);
}
