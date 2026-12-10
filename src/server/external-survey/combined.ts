import type { Prisma, PrismaClient } from '@prisma/client';
import { getEffectiveHospitalNameForDepartment } from '@/lib/effective-hospital';
import { residentConditionReports } from '@/lib/resident-conditions';
import { combineConditionMetrics } from '@/lib/external-survey/combined-conditions';
import type { Normalized } from '@/lib/external-survey/parse';
import type { SurveySummary } from '@/lib/external-survey/presentation';
import { canonicalSurveySpecialty, hospitalKey, readSurveySummary, RESIDENT_SOURCE_ID, resolveSurveyScope, surveyCatalog } from './public';

export async function readCombinedResidentConditions(db: PrismaClient, specialtyId: string, viewer: Parameters<typeof readSurveySummary>[2], visibleDepartments: Prisma.DepartmentWhereInput, local?: Parameters<typeof readSurveySummary>[3]): Promise<SurveySummary> {
  const external = await readSurveySummary(db, specialtyId, viewer, local);
  if (external.state === 'locked') return external;
  const catalog = await surveyCatalog(db);
  const canonical = canonicalSurveySpecialty(specialtyId, catalog);
  const specialtyIds = catalog.specialties.filter(s => canonicalSurveySpecialty(s.id, catalog) === canonical).map(s => s.id);
  const reviews = await db.review.findMany({
    where: { reviewerType: 'RESIDENT', verificationStatus: 'VERIFIED',
      submission: { is: { status: 'PUBLISHED', verificationStatus: 'VERIFIED', reviewerType: 'RESIDENT' } },
      department: { is: { AND: [visibleDepartments, { specialtyId: { in: specialtyIds } }] } } },
    select: { reviewerType: true, submission: { select: { roleDetails: true } }, department: { select: {
      name: true, residentsCount: true, institution: { select: { name: true } }, specialty: { select: { name: true } },
      metrics: { where: { metricKey: { in: ['תת מחלקה', 'subDepartment', 'sub_department', 'מספר_מתמחים', 'residentsCount', 'activeResidentsCount'] } }, select: { metricKey: true, label: true, rawValue: true, value: true } }
    } } }
  });
  const scope = local ? resolveSurveyScope(specialtyId, local.institutionName, catalog) : null;
  const reports = residentConditionReports(reviews.filter(review => {
    if (!local) return true;
    const hospital = getEffectiveHospitalNameForDepartment(review.department);
    const reviewScope = resolveSurveyScope(specialtyId, hospital, catalog);
    return scope ? reviewScope?.institutionId === scope.institutionId : hospitalKey(hospital) === hospitalKey(local.institutionName);
  }));
  if (!reports.some(report => Object.values(report.values).some(value => value !== undefined))) return external;

  // The response status concerns text approval, not numeric eligibility. Read
  // only normalized numbers/years; never ciphertext, identities or free text.
  // Only metrics admitted by readSurveySummary can consume these source rows.
  const needsSurveyRows = external.metrics.some(metric => reports.some(report => report.values[metric.key] !== undefined));
  const rows = needsSurveyRows ? await db.externalSurveyResponse.findMany({
    where: { sourceId: RESIDENT_SOURCE_ID, specialtyId: canonical, ...(local ? { institutionId: scope!.institutionId } : {}) },
    select: { reportYear: true, normalized: true }
  }) : [];
  const metrics = combineConditionMetrics(external.metrics, rows.map(row => ({ specialtyId: canonical, institutionId: scope?.institutionId ?? null, reportYear: row.reportYear, normalized: row.normalized as unknown as Normalized })), reports);
  const hasSurvey = external.metrics.length > 0;
  return { ...external, state: 'published', metrics, hasSiteReports: true,
    scopeLabel: local ? `${local.specialtyName} · ${local.institutionName} · כלל התחום בבית החולים` : undefined,
    sourceTitle: hasSurvey ? 'סקר „מתמחים מדברים על תנאים” וחוויות מתמחים מהאתר' : 'חוויות מתמחים מהאתר',
    sourceNote: `${hasSurvey ? 'עיקר איסוף הסקר נערך באוגוסט 2024, עם תשובות נוספות בהמשך. ' : ''}החישוב כולל דיווחי תנאים מחוויות מתמחים שאושרו באתר, לפי התשובות והשנים המוצגות בכל מדד. מספר הדיווחים אינו בהכרח מספר אנשים ייחודיים. הנתונים מתארים את השנים המדווחות ואינם מדידה של התנאים כיום.`
  };
}
