import { departmentEditSchema } from '@/lib/department-editor-fields';
import { z } from 'zod';
export const correctionLabels: Record<string, string> = {
  shortSummary: 'תיאור קצר', about: 'תיאור המחלקה', practicalInfo: 'מידע שימושי', contactName: 'איש/אשת קשר', publicContactEmail: 'דוא״ל', publicContactPhone: 'טלפון', residentsCount: 'מספר מתמחים', seniorPhysiciansCount: 'מספר בכירים', professorsAmongSeniors: 'שיעור פרופסורים (%)', departmentBoardPassA: 'מעבר שלב א׳ במחלקה (%)', departmentBoardPassB: 'מעבר שלב ב׳ במחלקה (%)', expectedOpenings: 'תקנים צפויים ב־2027',
};
export type CorrectionValues = Record<string, string | number | null>;
export const correctionSchema = departmentEditSchema.extend({ practicalInfo: z.string().trim().max(12000).optional() });
export function correctionValueText(value: unknown) { return value === null || value === undefined || value === '' ? 'לא נמסר' : String(value); }
