import { SHEBA_CARDIOLOGY_ID, isPermanentDepartment, PERMANENT_MISSING_DETAILS, NATIONAL_WAITING_KEYS, nationalWaitingMedian } from '@/lib/permanent-departments';
import { getDepartmentContributions } from '@/server/department-editors/contributions';
import { DepartmentContributionBanner } from '@/components/departments/department-contribution';
import { DepartmentCommittees, ArrayDepartmentDescriptions } from "@/components/departments/department-committees";
import { canEditDepartment } from "@/server/department-editors/service";
import { ACADEMIC_MISSING_VALUE, departmentAcademicValues, formatAcademicPercent } from '@/lib/department-academic-metrics';
import { formatGenderPercent } from '@/lib/gender-percent-display';
import { publicSurveyExperiences } from "@/server/staz-survey/public";
import { experienceRecommendation } from "@/lib/experience-recommendation";
import { getPublicExperienceReviews } from "@/lib/queries";
import { prisma as surveyPrisma } from "@/lib/prisma";
import { getSourceVisibility } from "@/lib/server/source-visibility";
import { DUNS100_TITLE, DUNS100_DESCRIPTION } from "@/lib/duns100-presentation";

import Link from "next/link";
import { ProfileSectionNav } from "@/components/departments/profile-section-nav";
import { ProductIcon, type ProductIconName } from "@/components/ui/product-icon";
import { MetricChart } from "@/components/departments/metric-chart";
import { DepartmentIndexPanel } from "@/components/career-fit/department-index-panel";
import { notFound, permanentRedirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { DepartmentPageActions } from "@/components/departments/department-page-actions";
import { PUBLIC_CONTACT_EMAIL } from "@/lib/contact";
import { DepartmentCompareProfileButton } from "@/components/departments/department-comparison-selection";
import { ExternalSurveyView } from "@/components/departments/external-survey-view";
import { getExternalSurveySummary } from "@/server/external-survey/summary";
import { DepartmentExperienceTabs } from "@/components/departments/department-experience-tabs";
import {
  FavoriteToggleButton,
  LoginRequiredBookmarkButton,
} from "@/components/departments/favorite-toggle-button";
import { InstitutionLogo } from "@/components/departments/institution-logo";
import { ExperienceCta } from "@/components/experience/experience-cta";
import { PageShell } from "@/components/layout/page-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { RatingStars } from "@/components/ui/rating-stars";
import { SectionHeading } from "@/components/ui/section-heading";
import {
  MetricContentTitle,
  MetricExplanationInfo,
  MetricExplanationProvider,
} from "@/components/metrics/metric-explanation";
import type { MetricExplanationKey } from "@/lib/metric-explanations";
import { getMetricExplanationOverrides } from "@/lib/server/metric-explanation-overrides";
import {
  LICENSE_TO_RESIDENCY_WAIT_TIME_LABEL,
  metadataDisplayAction,
  metadataSourceLabel,
  metadataTooltip,
  type MetricDisplayMetadata,
} from "@/lib/metric-display";
import { departmentNewResidentsRowsFromYearlyMetrics } from "@/lib/department-yearly-residents";
import {
  metricFieldLabel,
  resolveImportedMetric,
  resolveImportedMetricNumber,
  resolveImportedSalaryMetrics,
  resolveImportedYearlyMetric,
  resolveMetricDisplayMetadata,
} from "@/lib/imported-metric-resolver";
import {
  getDepartmentPageData,
  getDataExplanations,
  getReviewFormContext,
  requiredMedicalArraySpecialtyDisplayName,
  resolveInstitutionRegion,
} from "@/lib/queries";
import { duplicateAwareArrayMetricContributionCalculation } from "@/lib/array-metric-aggregation";
import {
  isSpreadsheetErrorValue,
  missingImportedDataText,
} from "@/lib/spreadsheet-errors";
import { formatDepartmentDisplayName } from "@/lib/utils";

type MetricSource =
  | "moh"
  | "hospital"
  | "duns100"
  | "openalex"
  | "demo"
  | "missing";

type ImportedMetric = {
  metricKey: string;
  label?: string | null;
  value: number | null;
  rawValue?: string | null;
  unit?: string | null;
  sourceNotes?: string | null;
  lastUpdated?: string | Date | null;
};

type ImportedYearlyMetric = {
  metricKey: string;
  year: number;
  value: number | null;
  rawValue?: string | null;
  unit?: string | null;
  sourceNotes?: string | null;
  lastUpdated?: string | Date | null;
};

type ProfileManagerRow = {
  id: string;
  name: string | null;
  title: string | null;
  role: string | null;
  departmentName: string;
  email: string | null;
  phone: string | null;
  singleEmailFallback: boolean;
};

type ExperiencePerspective = "student" | "intern" | "resident_or_physician";

const MISSING_IMPORTED_VALUE = missingImportedDataText;
const NEW_RESIDENTS_TOOLTIP =
  "גרף המציג את מספר המתמחים החדשים שהחלו את התמחותם בתחום בכלל הארץ בשנים האחרונות.";
const BURNOUT_TOOLTIP_SENTENCE =
  "ככל שהערך גבוה יותר, רמת השחיקה בתחום גבוהה יותר.";
const ACCEPTANCE_DISTRIBUTION_TITLE =
  "התפלגות קצב מציאת ההתמחות על פי דיווחי המתקבלים";
const ACCEPTANCE_DISTRIBUTION_TOOLTIP =
  "מספר הרופאים שדיווחו כי החלו התמחות בתחום, לפי משך הזמן שעבר עד תחילת ההתמחות. הדיווח עבור נתון זה אינו חובה ולכן הנתונים עשויים להיות חלקיים ואינם מייצגים בהכרח את כלל המתקבלים לתחום.";

function EmptyValue({ text = MISSING_IMPORTED_VALUE }: { text?: string }) {
  return <span className="text-slate-600">{text}</span>;
}

function roleDetailsContributionCategory(
  roleDetails: unknown,
): ExperiencePerspective | null {
  if (
    !roleDetails ||
    typeof roleDetails !== "object" ||
    Array.isArray(roleDetails)
  ) {
    return null;
  }

  const value = (roleDetails as Record<string, unknown>).contributionCategory;
  return value === "student" ||
    value === "intern" ||
    value === "resident_or_physician"
    ? value
    : null;
}

function reviewPerspective(review: {
  reviewerType: "RESIDENT" | "INTERN" | "STUDENT";
  submission?: { roleDetails: unknown } | null;
}): ExperiencePerspective {
  const category = roleDetailsContributionCategory(
    review.submission?.roleDetails,
  );
  if (category) return category;
  if (review.reviewerType === "STUDENT") return "student";
  if (review.reviewerType === "INTERN") return "intern";
  return "resident_or_physician";
}

function MetricInfoTip({
  metricKey,
  metricLabel,
  sourceLabel,
  text,
  lastUpdated,
  metricType,
  sourceUrl,
  displayAction,
}: {
  metricKey?: MetricExplanationKey;
  metricLabel?: string;
  sourceLabel: string;
  text?: string;
  lastUpdated?: string | Date | null;
  metricType?: string;
  sourceUrl?: string | null;
  displayAction?: string | null;
}) {
  return (
    <MetricExplanationInfo
      metricKey={metricKey}
      metricLabel={metricLabel ?? metricKey ?? "מדד"}
      fallbackText={text}
      sourceLabel={sourceLabel}
      sourceUrl={sourceUrl}
    />
  );
}

function hasMetricValue(value: string | number | null | undefined) {
  return value !== null && value !== undefined && String(value).trim().length > 0 && value !== MISSING_IMPORTED_VALUE;
}

function DataMetricCard({
  metricKey,
  label,
  value,
  sourceLabel,
  tooltip,
  lastUpdated,
  metricType = "נתון מחלקתי",
  caption,
  className = "",
  sourceUrl,
  displayAction,
  missingText = MISSING_IMPORTED_VALUE,
}: {
  missingText?: string;
  metricKey?: MetricExplanationKey;
  label: string;
  value: string | number | null | undefined;
  sourceLabel: string;
  tooltip?: string;
  lastUpdated?: string | Date | null;
  metricType?: string;
  caption?: string;
  className?: string;
  sourceUrl?: string | null;
  displayAction?: string | null;
}) {
  const hasValue =
    hasMetricValue(value);
  const metricIcons: Record<string, ProductIconName> = { activeResidents: "people", seniorPhysiciansCount: "people", professorsAmongSeniors: "award", departmentBoardPassA: "award", departmentBoardPassB: "award", medianWaitingTime: "clock", expectedOpenings: "building", officialResidencyDuration: "calendar", residencyDuration: "calendar", boardPassA: "award", boardPassB: "award", burnoutIndex: "pulse" };
  const isGeneralSpecialtyMetric =
    metricType === "נתון כללי לתחום" || metricType === "נתון ארצי לתחום";

  return (
    <div
      data-value-state={hasValue ? "available" : "missing"}
      className={`profile-data-metric flex min-h-[5.75rem] flex-col rounded-xl border border-slate-100 bg-white px-2.5 py-2.5 ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="profile-metric-label text-sm font-bold leading-5 text-slate-600">
            <ProductIcon name={metricIcons[metricKey ?? ""] ?? "document"}/>
            <MetricContentTitle metricKey={metricKey} fallbackTitle={label} />
          </p>
          {isGeneralSpecialtyMetric ? (
            <span className="mt-1 inline-flex rounded-lg bg-blue-50 px-2 py-0.5 text-[0.68rem] font-black text-blue-800">
              {metricType === "נתון ארצי לתחום"
                ? "ארצי לתחום"
                : "נתון כללי לתחום"}
            </span>
          ) : null}
        </div>
        <MetricInfoTip
          metricKey={metricKey}
          metricLabel={label}
          sourceLabel={sourceLabel}
          text={tooltip}
          lastUpdated={lastUpdated}
          metricType={metricType}
          sourceUrl={sourceUrl}
          displayAction={displayAction}
        />
      </div>
      <p
        className={`profile-metric-value mt-1.5 text-base font-black leading-tight ${hasValue ? "text-ink" : "text-slate-600"}`}
      >
        {hasValue ? value : missingText}
      </p>
      {caption ? (
        <p className="profile-metric-caption mt-1 text-xs font-normal text-slate-500">{caption}</p>
      ) : null}
    </div>
  );
}

function DurationBenchmarkCard({
  departmentYears,
  nationalYears,
  sourceLabel,
  tooltip,
  lastUpdated,
  sourceUrl,
  displayAction,
}: {
  departmentYears: number | null;
  nationalYears: number | null;
  sourceLabel: string;
  tooltip: string;
  lastUpdated?: string | Date | null;
  sourceUrl?: string | null;
  displayAction?: string | null;
}) {
  const values = [departmentYears, nationalYears].filter(
    (value): value is number => typeof value === "number",
  );
  const difference =
    typeof departmentYears === "number" && typeof nationalYears === "number"
      ? departmentYears - nationalYears
      : null;
  const comparisonLabel =
    difference === null
      ? null
      : Math.abs(difference) <= 0.25
        ? "דומה לממוצע הארצי"
        : difference < 0
          ? "קצר מהממוצע הארצי"
          : "ארוך מהממוצע הארצי";
  const rows = [
    { label: "מחלקה", value: departmentYears, barClassName: "bg-brand-700" },
    {
      label: "ממוצע ארצי בתחום",
      value: nationalYears,
      barClassName: "bg-teal-600",
    },
  ];

  return (
    <div className="profile-duration rounded-xl border border-slate-100 bg-white px-2.5 py-2.5" data-value-state={values.length > 0 ? "available" : "missing"}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold leading-5 text-slate-600">
            <MetricContentTitle
              metricKey="residencyDuration"
              fallbackTitle="משך התמחות ממוצע בפועל (שנים)"
            />
          </p>
          {comparisonLabel ? (
            <span className="mt-1 inline-flex rounded-lg bg-slate-100 px-2 py-0.5 text-[0.68rem] font-black text-slate-700">
              {comparisonLabel}
            </span>
          ) : null}
        </div>
        <MetricInfoTip
          metricKey="residencyDuration"
          metricLabel="משך התמחות ממוצע בפועל (שנים)"
          sourceLabel={sourceLabel}
          text={tooltip}
          metricType="נתון מחלקתי מול ממוצע ארצי בתחום"
          lastUpdated={lastUpdated}
          sourceUrl={sourceUrl}
          displayAction={displayAction}
        />
      </div>
      <MetricChart rows={rows.map(row => ({ label: row.label, value: row.value, displayValue: row.value === null ? undefined : `${formatYearsNumber(row.value)} שנים` }))} unit="משך ההתמחות בשנים" />
    </div>
  );
}

type DisplayMetric = {
  missingText?: string;
  id: string;
  metricKey?: MetricExplanationKey;
  label: string;
  value: string | number | null | undefined;
  sourceLabel: string;
  tooltip?: string;
  lastUpdated?: string | Date | null;
  metricType?: string;
  caption?: string;
  lowPriority?: boolean;
  sourceUrl?: string | null;
  displayAction?: string | null;
  className?: string;
};

function YearlyResidentsChart({
  rows,
  sourceLabel,
  lastUpdated,
  sourceUrl,
  displayAction,
  title = "מתמחים חדשים לפי שנה",
  tooltip = NEW_RESIDENTS_TOOLTIP,
  metricType = "נתון מחלקתי",
}: {
  rows: Array<{ year: number; value: number; rawValue?: string | null }>;
  sourceLabel: string;
  lastUpdated?: string | Date | null;
  sourceUrl?: string | null;
  displayAction?: string | null;
  title?: string;
  tooltip?: string;
  metricType?: string;
}) {

  return (
    <div className="profile-yearly rounded-xl border border-slate-100 bg-white px-2.5 py-2.5" data-value-state={rows.length > 0 ? "available" : "missing"}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-bold text-slate-600">
          <MetricContentTitle
            metricKey="newResidentsTrend"
            fallbackTitle={title}
          />
        </p>
        <MetricInfoTip
          metricKey="newResidentsTrend"
          metricLabel={title}
          sourceLabel={sourceLabel}
          text={tooltip}
          metricType={metricType}
          lastUpdated={lastUpdated}
          sourceUrl={sourceUrl}
          displayAction={displayAction}
        />
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-lg font-black text-slate-600">
          {MISSING_IMPORTED_VALUE}
        </p>
      ) : (
        <MetricChart rows={rows.map(row => ({ label: String(row.year), value: row.value, displayValue: row.rawValue ?? undefined }))} unit="מספר מתמחים חדשים" vertical />
      )}
    </div>
  );
}

function sanitizedProfileText(value?: string | null) {
  const text = value?.trim();
  if (!text) return null;

  if (/בסיסי|עתידי|לפני שהוזן|כיסוי מלא|בהמשך אפשר|מוכן לעדכונים/.test(text)) {
    return null;
  }

  return text;
}

function formatDepartmentHeaderTitle(
  departmentName: string,
  specialtyName: string,
  institutionName: string,
) {
  const withGeresh = (value: string) =>
    /^[א-ת]$/.test(value) ? `${value}׳` : value;
  const normalized = departmentName
    .replace(institutionName, "")
    .replace(/[״"`']/g, "׳")
    .replace(/\s+/g, " ")
    .trim();
  const standaloneSubDepartment = normalized.match(/^(?:מחלקה\s*)?([א-ת]׳?)$/);

  if (standaloneSubDepartment) {
    return `מחלקה ${withGeresh(standaloneSubDepartment[1])}`;
  }

  if (normalized.startsWith(`${specialtyName} `)) {
    const suffix = normalized.slice(specialtyName.length).trim();
    const simpleSuffix = suffix.match(/^(?:מחלקה\s*)?([א-ת]׳?)$/);

    if (simpleSuffix) {
      return `מחלקה ${withGeresh(simpleSuffix[1])}`;
    }
  }

  const embeddedSubDepartment = normalized.match(/מחלקה\s+([א-ת]׳?)/);
  if (embeddedSubDepartment) {
    return `מחלקה ${withGeresh(embeddedSubDepartment[1])}`;
  }

  return normalized || departmentName;
}

function clampPercent(value: number) {
  return Math.max(0, Math.min(100, value));
}

function genderPercentFromText(
  value: string | null | undefined,
  gender: "women" | "men",
) {
  if (!value) return null;
  const normalized = value.replace(",", ".");
  const labels =
    gender === "women"
      ? ["נשים", "אישה", "נקבות", "female", "women"]
      : ["גברים", "גבר", "זכרים", "male", "men"];
  const labelPattern = labels.join("|");
  const before = normalized.match(
    new RegExp(`(?:${labelPattern})[^0-9]{0,12}(\\d+(?:\\.\\d+)?)\\s*%?`, "i"),
  );
  const after = normalized.match(
    new RegExp(`(\\d+(?:\\.\\d+)?)\\s*%?[^0-9]{0,12}(?:${labelPattern})`, "i"),
  );
  const parsed = Number(before?.[1] ?? after?.[1]);

  return Number.isFinite(parsed) ? clampPercent(parsed) : null;
}

function GenderBalanceCard({
  womenPercent,
  menPercent,
  sourceLabel,
  tooltip,
  lastUpdated,
  sourceUrl,
  displayAction,
}: {
  womenPercent: number | null;
  menPercent: number | null;
  sourceLabel: string;
  tooltip: string;
  lastUpdated?: string | Date | null;
  sourceUrl?: string | null;
  displayAction?: string | null;
}) {
  const hasValue = womenPercent !== null || menPercent !== null;

  return (
    <div className="profile-gender rounded-xl border border-slate-100 bg-white px-2.5 py-2.5" data-value-state={hasValue ? "available" : "missing"}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-bold leading-5 text-slate-600">
          <MetricContentTitle
            metricKey="genderDistribution"
            fallbackTitle="איזון מגדרי"
          />
        </p>
        <MetricInfoTip
          metricKey="genderDistribution"
          metricLabel="איזון מגדרי"
          sourceLabel={sourceLabel}
          text={tooltip}
          metricType="נתון מחלקתי"
          lastUpdated={lastUpdated}
          sourceUrl={sourceUrl}
          displayAction={displayAction}
        />
      </div>
      {!hasValue ? (
        <p className="mt-2 text-lg font-black text-slate-600">
          {MISSING_IMPORTED_VALUE}
        </p>
      ) : (
        <div className="gender-breakdown">
          <div><span>נשים</span><strong>{formatGenderPercent(womenPercent) ?? "אין נתון"}</strong></div>
          <div><span>גברים</span><strong>{menPercent === null ? "אין נתון" : `${menPercent.toLocaleString("he-IL")}%`}</strong></div>
        </div>
      )}
    </div>
  );
}

function AcceptanceDistributionCard({
  rows,
  sourceLabel,
  tooltip,
  metricType,
  lastUpdated,
  sourceUrl,
  displayAction,
}: {
  rows: Array<{ label: string; value: number; displayValue: string }>;
  sourceLabel: string;
  tooltip: string;
  metricType: string;
  lastUpdated?: string | Date | null;
  sourceUrl?: string | null;
  displayAction?: string | null;
}) {

  return (
    <div className="profile-acceptance rounded-xl border border-slate-100 bg-white px-2.5 py-2.5" data-value-state={rows.length > 0 ? "available" : "missing"}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold leading-5 text-slate-600">
            <MetricContentTitle
              metricKey="acceptanceDistribution"
              fallbackTitle={ACCEPTANCE_DISTRIBUTION_TITLE}
            />
          </p>
          {metricType === "נתון כללי לתחום" ||
          metricType === "נתון ארצי לתחום" ? (
            <span className="mt-1 inline-flex rounded-lg bg-blue-50 px-2 py-0.5 text-[0.68rem] font-black text-blue-800">
              {metricType.replace(/^נתון\s+/, "")}
            </span>
          ) : null}
        </div>
        <MetricInfoTip
          metricKey="acceptanceDistribution"
          metricLabel={ACCEPTANCE_DISTRIBUTION_TITLE}
          sourceLabel={sourceLabel}
          text={tooltip}
          metricType={metricType}
          lastUpdated={lastUpdated}
          sourceUrl={sourceUrl}
          displayAction={displayAction}
        />
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-base font-black text-slate-600">
          {MISSING_IMPORTED_VALUE}
        </p>
      ) : (
        <MetricChart rows={rows} unit="מספר דיווחים לפי זמן למציאת התמחות" />
      )}
    </div>
  );
}

function QuickHighlightCard({
  metricKey,
  label,
  value,
  sourceLabel,
  tooltip,
  metricType,
  lastUpdated,
  missingText = "לא זמין",
  sourceUrl,
  displayAction,
}: {
  metricKey?: MetricExplanationKey;
  label: string;
  value: string | number | null | undefined;
  sourceLabel: string;
  tooltip: string;
  metricType?: string;
  lastUpdated?: string | Date | null;
  missingText?: string;
  sourceUrl?: string | null;
  displayAction?: string | null;
}) {
  const hasValue =
    hasMetricValue(value);

  return (
    <div className="profile-quick-metric rounded-xl border border-slate-100 bg-white px-2.5 py-2" data-value-state={hasValue ? "available" : "missing"}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[0.68rem] font-black text-slate-500">
          <MetricContentTitle metricKey={metricKey} fallbackTitle={label} />
        </p>
        <MetricInfoTip
          metricKey={metricKey}
          metricLabel={label}
          sourceLabel={sourceLabel}
          text={tooltip}
          metricType={metricType}
          lastUpdated={lastUpdated}
          sourceUrl={sourceUrl}
          displayAction={displayAction}
        />
      </div>
      {metricType && <span className="profile-metric-level">{metricType}</span>}
      <p
        className={`mt-1 text-sm font-black leading-tight ${hasValue ? "text-ink" : "text-slate-600"}`}
      >
        {hasValue ? value : missingText}
      </p>
    </div>
  );
}

function SalaryGapHighlight({
  metadata,
  centerMetric,
  peripheryMetric,
  gapMetric,
  metricType,
}: {
  metadata?: MetricDisplayMetadata | null;
  centerMetric?: ImportedMetric | null;
  peripheryMetric?: ImportedMetric | null;
  gapMetric?: ImportedMetric | null;
  metricType: string;
}) {
  const centerSalary =
    typeof centerMetric?.value === "number" ? centerMetric.value : null;
  const peripherySalary =
    typeof peripheryMetric?.value === "number" ? peripheryMetric.value : null;
  const calculatedGap =
    typeof centerSalary === "number" && typeof peripherySalary === "number"
      ? peripherySalary - centerSalary
      : null;
  const gap =
    typeof gapMetric?.value === "number" ? gapMetric.value : calculatedGap;
  const tooltip = metadataTooltip(
    metadata,
    "פער שכר לטובת פריפריה לפי סימולטור שכר הר״י.",
  );
  const hasSalaryComparison =
    typeof centerSalary === "number" || typeof peripherySalary === "number";

  return (
    <div className="profile-salary rounded-xl border border-brand-200 bg-brand-50/40 px-3 py-3" data-value-state={gap !== null || hasSalaryComparison ? "available" : "missing"}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-bold text-brand-900">
          <MetricContentTitle
            metricKey="salaryGap"
            fallbackTitle={metricLabelFromMetadata(metadata, "פער שכר")}
          />
        </p>
        <MetricInfoTip
          metricKey="salaryGap"
          metricLabel={metricLabelFromMetadata(metadata, "פער שכר")}
          sourceLabel={metadataSourceLabel(metadata, "סימולטור שכר של הר״י")}
          text={tooltip}
          metricType={metricType}
          sourceUrl={metadata?.sourceUrl}
          displayAction={metadataDisplayAction(metadata)}
        />
      </div>
      <span className="profile-metric-level">{metricType}</span>
      <p className="mt-1 text-sm font-black text-ink">
        {typeof gap === "number"
          ? `${formatWholeImportedNumber(gap)} ₪`
          : MISSING_IMPORTED_VALUE}
      </p>
      {hasSalaryComparison ? (
        <MetricChart unit="שכר בש״ח" rows={[
          { label: "ללא פריפריה", value: centerSalary },
          { label: "פריפריה", value: peripherySalary },
        ]} />
      ) : null}
    </div>
  );
}

const acceptanceMetricInputs = [
  {
    id: "accepted-immediately",
    label: "מצאו התמחות מיד",
    keys: [
      "מספר המתקבלים שדיווחו שמצאו מיד התמחות",
      "acceptedImmediatelyReports",
    ],
    tooltip: ACCEPTANCE_DISTRIBUTION_TOOLTIP,
  },
  {
    id: "accepted-within-six-months",
    label: "מצאו עד חצי שנה",
    keys: [
      "מספר המתקבלים שדיווחו שמצאו עד חצי שנה",
      "acceptedWithinSixMonthsReports",
    ],
    tooltip: ACCEPTANCE_DISTRIBUTION_TOOLTIP,
  },
  {
    id: "accepted-within-one-year",
    label: "מצאו עד שנה",
    keys: [
      "מספר המתקבלים שדיווחו שמצאו עד שנה",
      "acceptedWithinOneYearReports",
    ],
    tooltip: ACCEPTANCE_DISTRIBUTION_TOOLTIP,
  },
  {
    id: "accepted-within-two-years",
    label: "מצאו עד שנתיים",
    keys: [
      "מספר המתקבלים שדיווחו שמצאו עד שנתיים",
      "acceptedWithinTwoYearsReports",
    ],
    tooltip: ACCEPTANCE_DISTRIBUTION_TOOLTIP,
  },
  {
    id: "accepted-after-two-years",
    label: "מצאו אחרי שנתיים",
    keys: [
      "מספר המתקבלים שדיווחו שמצאו אחרי שנתיים",
      "acceptedAfterTwoYearsReports",
    ],
    tooltip: ACCEPTANCE_DISTRIBUTION_TOOLTIP,
  },
];

function formatImportedNumber(value: number) {
  return new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(
    value,
  );
}

function formatWholeImportedNumber(value: number) {
  return new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 }).format(
    value,
  );
}

function isInvalidImportedRawValue(value: string | null | undefined) {
  return isSpreadsheetErrorValue(value);
}

function formatImportedMetricValue(
  metric: ImportedMetric | ImportedYearlyMetric,
) {
  if (isInvalidImportedRawValue(metric.rawValue)) {
    return null;
  }

  if (metric.rawValue) {
    return metric.rawValue;
  }

  if (typeof metric.value !== "number" || !Number.isFinite(metric.value)) {
    return "נשמר כטקסט";
  }

  const formattedValue = formatImportedNumber(metric.value);

  if (metric.unit === "%") return `${formattedValue}%`;
  if (metric.unit === "currency") return `${formattedValue} ₪`;
  if (metric.unit === "months") return `${formattedValue} חודשים`;
  if (metric.unit === "years") return `${formattedValue} שנים`;
  if (metric.unit === "score") return formattedValue;
  if (metric.unit && metric.unit !== "count")
    return `${formattedValue} ${metric.unit}`;

  return formattedValue;
}

function formatRoundedPercentMetricValue(
  metric: ImportedMetric | ImportedYearlyMetric | null | undefined,
) {
  if (!metric || isInvalidImportedRawValue(metric.rawValue)) return null;
  const normalizedRaw = metric.rawValue
    ? metric.rawValue.replace(/[₪$%]/g, "").trim()
    : null;
  const rawNumber = normalizedRaw
    ? Number(
        normalizedRaw.includes(".")
          ? normalizedRaw.replace(/,/g, "")
          : normalizedRaw.replace(",", "."),
      )
    : null;
  const value =
    typeof metric.value === "number" && Number.isFinite(metric.value)
      ? metric.value
      : rawNumber;

  return typeof value === "number" && Number.isFinite(value)
    ? `${formatWholeImportedNumber(value)}%`
    : null;
}

function durationYearsFromText(
  value: string | number | null | undefined,
  unit?: string | null,
) {
  if (value === null || value === undefined) return null;

  const text = String(value).trim();
  if (!text) return null;

  const numberMatches = text.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const values = numberMatches
    .map((item) => Number(item.replace(",", ".")))
    .filter((item) => Number.isFinite(item));
  if (values.length === 0) return null;

  const shouldConvertFromMonths =
    unit === "months" ||
    /חודש/.test(text) ||
    values.some((item) => item > 12 && item <= 180);
  const years = values.map((item) =>
    shouldConvertFromMonths ? item / 12 : item,
  );

  return years.reduce((sum, item) => sum + item, 0) / years.length;
}

function durationYearsFromMetric(
  metric: ImportedMetric | ImportedYearlyMetric | null | undefined,
) {
  if (!metric || isInvalidImportedRawValue(metric.rawValue)) return null;

  return durationYearsFromText(
    metric.rawValue ?? (typeof metric.value === "number" ? metric.value : null),
    metric.unit,
  );
}

function formatYearsNumber(value: number) {
  return new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(
    value,
  );
}

function formatDurationMetricInYears(
  metric: ImportedMetric | ImportedYearlyMetric | null | undefined,
) {
  if (!metric || isInvalidImportedRawValue(metric.rawValue)) {
    return null;
  }

  const rawText = metric.rawValue?.trim();
  const numericText =
    rawText ?? (typeof metric.value === "number" ? String(metric.value) : "");
  const numberMatches = numericText.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const values = numberMatches
    .map((item) => Number(item.replace(",", ".")))
    .filter((value) => Number.isFinite(value));

  if (values.length === 0) {
    return formatImportedMetricValue(metric);
  }

  const shouldConvertFromMonths =
    metric.unit === "months" ||
    /חודש/.test(rawText ?? "") ||
    values.some((value) => value > 12 && value <= 180);

  const formattedValues = values.map((value) => {
    const years = shouldConvertFromMonths ? value / 12 : value;
    return new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(
      years,
    );
  });

  return `${formattedValues.join(" - ")} שנים`;
}

function formatDurationTextInYears(value: string | number | null | undefined) {
  if (value === null || value === undefined) return null;

  const text = String(value).trim();
  if (!text) return null;

  const numberMatches = text.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const values = numberMatches
    .map((item) => Number(item.replace(",", ".")))
    .filter((item) => Number.isFinite(item));

  if (values.length === 0) return text;

  const shouldConvertFromMonths =
    /חודש/.test(text) || values.some((item) => item > 12 && item <= 180);
  const formattedValues = values.map((item) => {
    const years = shouldConvertFromMonths ? item / 12 : item;
    return new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(
      years,
    );
  });

  return `${formattedValues.join(" - ")} שנים`;
}

function sourceLabelFromNotes(sourceNotes?: string | null) {
  const normalized = sourceNotes?.trim();
  if (!normalized) return null;

  if (/openalex/i.test(normalized)) return "OpenAlex";
  if (/הר[״"׳']?י|ima/i.test(normalized)) return "הר״י";
  if (/דיווח|מתמחים/i.test(normalized)) return "דיווחי מתמחים משרד הבריאות";
  if (/משרד הבריאות|moh|ministry/i.test(normalized)) return "משרד הבריאות";
  if (normalized.length <= 42) return normalized;

  return null;
}

function importedSourceLabel(
  metric: ImportedMetric | ImportedYearlyMetric | null | undefined,
  fallback: string,
) {
  return sourceLabelFromNotes(metric?.sourceNotes) ?? fallback;
}

function appendTooltipSentence(text: string, sentence: string) {
  return text.includes(sentence) ? text : `${text} ${sentence}`;
}

function departmentMetricMetadata(
  metadata: MetricDisplayMetadata[],
  ...metricKeysOrCriteria: string[]
) {
  const [fieldOrKey, ...aliases] = metricKeysOrCriteria;
  if (!fieldOrKey) return null;

  return resolveMetricDisplayMetadata(
    metadata,
    "Master_Dept",
    fieldOrKey,
    aliases,
  );
}

function specialtyMetricMetadata(
  metadata: MetricDisplayMetadata[],
  ...metricKeysOrCriteria: string[]
) {
  const [fieldOrKey, ...aliases] = metricKeysOrCriteria;
  if (!fieldOrKey) return null;

  return resolveMetricDisplayMetadata(
    metadata,
    "MASTER_Spec",
    fieldOrKey,
    aliases,
  );
}

function metricLabelFromMetadata(
  metadata: MetricDisplayMetadata | null | undefined,
  fallback: string,
) {
  return metadata?.readableLabel || fallback;
}

function metricTypeFromMetadata(
  metadata: MetricDisplayMetadata | null | undefined,
  fallback = "נתון מחלקתי",
) {
  return metadata?.isNationalMetric ? "נתון ארצי לתחום" : fallback;
}

function highlightedCardClass(
  metadata: MetricDisplayMetadata | null | undefined,
) {
  return metadata?.isHighlighted ? "border-brand-200 bg-amber-50/70" : "";
}

const readableMetricLabels: Record<string, string> = {
  officialResidencyDuration: "משך התמחות רשמי",
  actualAverageDuration: "משך ממוצע בפועל",
  medianWaitingTime: LICENSE_TO_RESIDENCY_WAIT_TIME_LABEL,
  residentsCount: "מספר מתמחים",
  activeResidentsCount: "מספר מתמחים",
  boardStageAPassRate: "מעבר שלב א׳",
  inherited_boardStageAPassRate: "מעבר שלב א׳",
  burnoutIndex: "מדד שחיקה",
  departmentalPublicationsCount: "מספר פרסומים מחלקתי",
  boardStageBPassRate: "מעבר שלב ב׳",
  inherited_boardStageBPassRate: "מעבר שלב ב׳",
  expectedOpenings2026: "צפי משרות חדשות ב-2027",
  medianElectiveDemand: "מספר אלקטיביסטים חציוני",
  seniorPhysiciansCount: "מספר בכירים",
  duns100PhysiciansCount: "רופאים ב-DUNS100",
  newResidents: "מתמחים חדשים",
};

function readableMetricLabel(value: string) {
  return readableMetricLabels[value] ?? metricFieldLabel(value);
}

function findImportedMetric(
  metrics: ImportedMetric[],
  ...metricKeys: string[]
) {
  const [fieldOrKey, ...aliases] = metricKeys;
  if (!fieldOrKey) return null;

  return resolveImportedMetric(metrics, fieldOrKey, {
    aliases,
    entityLabel: "department page",
  });
}

function importedMetricNumber(
  metrics: ImportedMetric[],
  ...metricKeys: string[]
) {
  const [fieldOrKey, ...aliases] = metricKeys;
  if (!fieldOrKey) return null;

  return resolveImportedMetricNumber(metrics, fieldOrKey, {
    aliases,
    entityLabel: "department page",
  });
}

function latestYearlyMetric(
  metrics: ImportedYearlyMetric[],
  metricKey: string,
  options: { beforeYear?: number; year?: number } = {},
) {
  return resolveImportedYearlyMetric(metrics, metricKey, options);
}

function duplicateAwareArrayMetricCalculation(
  values: Array<number | null | undefined>,
  denominator: number,
  countsAsPhysicalDepartment?: boolean[],
) {
  return duplicateAwareArrayMetricContributionCalculation(
    values.map((value, index) => ({
      value,
      countsAsPhysicalDepartment: countsAsPhysicalDepartment?.[index] ?? true,
    })),
    denominator,
  );
}

type MetricRange = {
  min: number;
  max: number;
  raw: string;
};

function parseMetricRange(
  value: string | null | undefined,
): MetricRange | null {
  if (!value) return null;
  const normalizedValue = value
    .trim()
    .replace(/[–—]/g, "-")
    .replace(/\s*-\s*/g, "-");
  const match = normalizedValue.match(/^(\d+(?:[.,]\d+)?)-(\d+(?:[.,]\d+)?)$/);
  if (!match) return null;

  const min = Number(match[1].replace(",", "."));
  const max = Number(match[2].replace(",", "."));
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;

  return {
    min: Math.min(min, max),
    max: Math.max(min, max),
    raw: value,
  };
}

function formatRangeNumber(value: number) {
  return value.toLocaleString("he-IL", { maximumFractionDigits: 2 });
}

function formatMetricRange(range: { min: number; max: number } | null) {
  return range
    ? `${formatRangeNumber(range.min)} - ${formatRangeNumber(range.max)}`
    : null;
}

function duplicateAwareArrayRangeCalculation(
  ranges: Array<MetricRange | null>,
  denominator: number,
) {
  const presentRanges = ranges.filter((range): range is MetricRange =>
    Boolean(range),
  );
  const duplicatedAcrossAllRows =
    denominator > 1 &&
    presentRanges.length === denominator &&
    presentRanges.every(
      (range) =>
        Math.abs(range.min - presentRanges[0].min) < 0.000001 &&
        Math.abs(range.max - presentRanges[0].max) < 0.000001,
    );
  const correctedRange =
    presentRanges.length === 0
      ? null
      : duplicatedAcrossAllRows
        ? {
            min: presentRanges[0].min / denominator,
            max: presentRanges[0].max / denominator,
          }
        : {
            min:
              presentRanges.reduce((sum, range) => sum + range.min, 0) /
              presentRanges.length,
            max:
              presentRanges.reduce((sum, range) => sum + range.max, 0) /
              presentRanges.length,
          };

  return {
    rawRanges: ranges.map((range) => range?.raw ?? null),
    parsedRanges: ranges.map((range) =>
      range ? { min: range.min, max: range.max } : null,
    ),
    denominator,
    duplicatedAcrossAllRows,
    calculationMode: duplicatedAcrossAllRows
      ? "representative range divided by arrayDepartmentCount"
      : "average min/max across departments with a range value",
    correctedRange,
    displayedRange: formatMetricRange(correctedRange),
  };
}

function formatMetricNumber(value: number | null) {
  if (value === null) {
    return null;
  }

  return Number.isInteger(value)
    ? value.toLocaleString("he-IL")
    : value.toLocaleString("he-IL", { maximumFractionDigits: 1 });
}

function splitContactEmails(value?: string | null) {
  return (value ?? "")
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function safeJsonForHtml(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function metricCardFromImported(
  metrics: ImportedMetric[],
  input: {
    id: string;
    label?: string;
    keys: string[];
    sourceLabel: string;
    tooltip?: string;
    valueOverride?: string | number | null;
    metricType?: string;
    lowPriority?: boolean;
  },
): DisplayMetric {
  const metric = findImportedMetric(metrics, ...input.keys);
  const value =
    input.valueOverride ?? (metric ? formatImportedMetricValue(metric) : null);

  return {
    id: input.id,
    label:
      input.label ??
      readableMetricLabel(metric?.metricKey ?? input.keys[0] ?? input.id),
    value,
    sourceLabel: importedSourceLabel(metric, input.sourceLabel),
    tooltip: input.tooltip,
    lastUpdated: metric?.lastUpdated,
    metricType: input.metricType ?? "נתון מחלקתי",
    lowPriority: input.lowPriority,
  };
}

function sourceFromName(sourceName: string | null | undefined): MetricSource {
  const normalized = (sourceName ?? "").toUpperCase();

  if (normalized === "DUNS100") return "duns100";
  if (normalized === "DEMO") return "demo";
  if (normalized.includes("MOH") || normalized.includes("MINISTRY"))
    return "moh";

  return "hospital";
}

function isPresentNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function sourceLabelFromExternalMetricSource(
  sourceName: string | null | undefined,
) {
  const normalized = (sourceName ?? "").toUpperCase();

  if (normalized === "DUNS100") return "DUNS100";
  if (normalized.includes("MOH") || normalized.includes("MINISTRY"))
    return "משרד הבריאות";

  return "נתונים ומדדים מרכזיים";
}

function numberFromUnknown(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function rawJsonObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function hIndexEstimateFromRaw(rawValue: unknown) {
  const raw = rawJsonObject(rawValue);
  if (!raw) return null;

  const direct =
    numberFromUnknown(raw.hIndexEstimate) ??
    numberFromUnknown(raw.h_index_estimate) ??
    numberFromUnknown(raw.hIndex) ??
    numberFromUnknown(raw.h_index);

  if (direct !== null) return direct;

  const meta = rawJsonObject(raw.meta);
  return (
    numberFromUnknown(meta?.hIndexEstimate) ??
    numberFromUnknown(meta?.h_index_estimate) ??
    numberFromUnknown(meta?.hIndex) ??
    numberFromUnknown(meta?.h_index)
  );
}

function departmentLockCopy(session: Awaited<ReturnType<typeof getSession>>) {
  if (!session) {
    return {
      title: "העמוד המלא פתוח למשתמשים מאומתים",
      description:
        "כדי לצפות בנתוני המחלקה, ביקורות, משרות ופרטי קשר יש להתחבר או לפתוח חשבון עם אימות סטטוס מקצועי.",
      ctaHref: "/login",
      ctaLabel: "התחברות",
    };
  }

  if (session.verificationStatus === "REJECTED") {
    return {
      title: "אימות הסטטוס לא אושר",
      description: `הגישה לחשבון נחסמה. אפשר להירשם מחדש עם אסמכתא מתאימה או ליצור קשר עם ${PUBLIC_CONTACT_EMAIL}.`,
      ctaHref: "/signup",
      ctaLabel: "הרשמה מחדש",
    };
  }

  return {
    title: "הסטטוס המקצועי ממתין לאישור",
    description:
      "כתובת המייל אומתה, והמסמך שהעלית נמצא בבדיקת אדמין. לאחר אישור הסטטוס תיפתח הגישה המלאה לעמודי המחלקות.",
    ctaHref: "/dashboard",
    ctaLabel: "בדיקת סטטוס",
  };
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const id =
    typeof query.departmentId === "string"
      ? query.departmentId
      : Array.isArray(query.departmentId)
        ? query.departmentId[0]
        : null;
  const department = await getDepartmentPageData(slug, undefined, id);
  return {
    title: department
      ? `${department.name} · ${department.institution.name} | hitmachut.org`
      : "מחלקה לא נמצאה | hitmachut.org",
    description: "נתוני המחלקה, מקורות מידע וחוויות קהילה לפי הרשאות.",
    alternates: {
      canonical: `/departments/${encodeURIComponent(department?.slug ?? slug)}`,
    },
    ...(!department ? { robots: { index: false, follow: false } } : {}),
  };
}

export default async function DepartmentDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sourceVisibility = await getSourceVisibility();
  const [{ slug }, resolvedSearchParams, session] = await Promise.all([
    params,
    searchParams,
    getSession(),
  ]);
  const requestedDepartmentId = resolvedSearchParams.departmentId;
  const departmentId =
    typeof requestedDepartmentId === "string"
      ? requestedDepartmentId
      : Array.isArray(requestedDepartmentId)
        ? (requestedDepartmentId[0] ?? null)
        : null;
  const retiredSlug = "מרכז-רפואי-רבין-diagnostic-radiology-רדיולוגיה-אבחנתית";
  if (departmentId === "cmpnietv40a7w11de1qz04shu" || (!departmentId && decodeURIComponent(slug) === retiredSlug)) {
    const campusSlug = "ביהח-בילינסון-מרכז-רפואי-רבין-diagnostic-radiology-רדיולוגיה-אבחנתית-רבין";
    permanentRedirect(`/departments/${encodeURIComponent(campusSlug)}`);
  }
  const [department, dataExplanations] = await Promise.all([
    getDepartmentPageData(slug, session?.userId, departmentId),
    getDataExplanations(),
  ]);

  if (!department) {
    notFound();
  }

  if (
    process.env.NODE_ENV !== "production" &&
    departmentId &&
    department.id !== departmentId
  ) {
    console.warn(
      `[department-page] requested departmentId ${departmentId} rendered ${department.id} for slug ${slug}`,
    );
  }

  const [reviewContext, metricExplanationOverrides] = await Promise.all([
    getReviewFormContext(department.slug),
    getMetricExplanationOverrides({
      specialtyId: department.specialty.id,
      departmentId: department.id,
    }),
  ]);
  const editorAccess = session ? await canEditDepartment(session.userId, department.id) : false;
  const region = resolveInstitutionRegion(department.institution);
  const isMedicalArrayProfile = Boolean(
    department.specialty.groupAsArray && department.medicalArray,
  );
  const profileTerm = isMedicalArrayProfile ? "מערך" : "מחלקה";
  const profileMissingText = MISSING_IMPORTED_VALUE;
  const arraySpecialtyName = requiredMedicalArraySpecialtyDisplayName(
    department.specialty.name,
  );
  const profileTitle = isMedicalArrayProfile
    ? `מערך ${arraySpecialtyName}`
    : formatDepartmentHeaderTitle(
        department.name,
        department.specialty.name,
        department.institution.name,
      );
  const rawProfileDescription = isMedicalArrayProfile
    ? department.medicalArray?.description ||
      department.about ||
      department.shortSummary
    : department.about || department.shortSummary;
  const profileDescription = sanitizedProfileText(rawProfileDescription);
  const practicalInfo = sanitizedProfileText(department.practicalInfo);
  const profileExternalMetrics = isMedicalArrayProfile
    ? (department.medicalArray?.externalMetrics ?? [])
    : department.externalMetrics;
  const arrayDepartments = isMedicalArrayProfile
    ? (department.medicalArray?.departments ?? [])
    : [];
  const contributionDepartments = isMedicalArrayProfile ? arrayDepartments : [department];
  const departmentContributions = await getDepartmentContributions(contributionDepartments.map(item => item.id));
  const contributionDetails = departmentContributions.map(row => ({ id: row.departmentId, name: contributionDepartments.find(item => item.id === row.departmentId)?.name ?? '', updatedAt: row.updatedAt }));
  const arrayDepartmentPhysicalFlags = arrayDepartments.map(
    (arrayDepartment) =>
      !("countsAsPhysicalDepartment" in arrayDepartment) ||
      arrayDepartment.countsAsPhysicalDepartment !== false,
  );
  const arrayDepartmentCount =
    arrayDepartmentPhysicalFlags.filter(Boolean).length ||
    arrayDepartments.length;
  const importedDepartmentMetrics = department.metrics;
  const importedDepartmentYearlyMetrics = department.yearlyMetrics;
  const permanentDepartment = isPermanentDepartment(department.id);
  const missingPermanentDetails = permanentDepartment && department.dataSourceNotes === PERMANENT_MISSING_DETAILS;
  const importedSpecialtyMetrics = missingPermanentDetails ? department.specialty.metrics.filter(row => NATIONAL_WAITING_KEYS.includes(row.metricKey)) : department.specialty.metrics;
  const contactEmails = splitContactEmails(department.publicContactEmail);
  const websiteUrl = department.websiteUrl ?? department.institution.websiteUrl;
  const departmentNewResidentsRows =
    departmentNewResidentsRowsFromYearlyMetrics(
      importedDepartmentYearlyMetrics,
    );
  const arrayAverageTooltip =
    "הנתון מחושב כממוצע למחלקה במערך: סך הערכים במערך חלקי מספר המחלקות במערך.";
  const expectedOpeningsArrayTooltip =
    "הטווח מבוסס על רבעוני מספר המתמחים החדשים בשנים האחרונות ומוצג כהערכה למחלקה ממוצעת במערך. אם אותו טווח מופיע בכל מחלקות המערך, הוא מחולק במספר המחלקות; אם הטווחים שונים, מוצג ממוצע הטווחים במחלקות עם נתון.";
  const compareOption = {
    id: department.id,
    slug: department.slug,
    name: profileTitle,
    institutionName: department.institution.name,
    institutionSlug: department.institution.slug,
    specialtyId: department.specialty.id,
    specialtyName: arraySpecialtyName,
    isArray: isMedicalArrayProfile,
  };
  const canViewDepartmentDetails = Boolean(
    session && (session.role === "admin" || (session.emailVerified && session.verificationStatus === "VERIFIED")),
  );

  if (!canViewDepartmentDetails) {
    const lock = departmentLockCopy(session);

    return (
      <PageShell className="profile-page space-y-5 py-6">
        <section className="rounded-xl border border-brand-100 bg-white px-4 py-5 shadow-panel md:px-5">
          <div className="flex gap-4">
            <InstitutionLogo institution={department.institution} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap gap-2">
                <Badge>{department.specialty.name}</Badge>
                <Badge tone="default">{profileTerm}</Badge>
                <Badge tone="default">{region}</Badge>
              </div>
              <h1 className="mt-3 break-words text-3xl font-bold leading-tight text-ink md:text-4xl">
                {profileTitle}
              </h1>
              <p className="mt-2 text-lg font-bold leading-7 text-slate-700">
                {department.institution.name}
              </p>
            </div>
          </div>
        </section>

        <Card className="mx-auto max-w-2xl rounded-xl text-center">
          <p className="text-sm font-bold text-brand-600">גישה מוגנת</p>
          <h2 className="mt-2 text-2xl font-black text-ink">{lock.title}</h2>
          <p className="mt-3 text-sm leading-7 text-slate-600">
            {lock.description}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <DepartmentCompareProfileButton
              option={compareOption}
              isAuthenticated={Boolean(session)}
            />
            <Link
              href={lock.ctaHref}
              className="rounded-lg bg-brand-700 px-5 py-3 text-sm font-semibold text-white"
            >
              {lock.ctaLabel}
            </Link>
            {!session ? (
              <Link
                href="/signup"
                className="rounded-lg border border-brand-200 px-5 py-3 text-sm font-semibold text-brand-800"
              >
                הרשמה ואימות
              </Link>
            ) : null}
          </div>
        </Card>
      </PageShell>
    );
  }

  const surveyExperiences = await publicSurveyExperiences(surveyPrisma, isMedicalArrayProfile ? arrayDepartments.map(d => d.id) : [department.id], session, isMedicalArrayProfile && department.medicalArray ? [department.medicalArray.id] : []);
  const nativeExperienceReviews = isMedicalArrayProfile ? await getPublicExperienceReviews(arrayDepartments.map(d => d.id)) : department.reviews;
  const departmentExperienceReviews = nativeExperienceReviews.map(review => ({
    ...review, publishedAt: review.publishedAt ? new Date(review.publishedAt).toISOString() : null, perspective: reviewPerspective(review)
  }));
  const residentSurvey = await getExternalSurveySummary(department.specialty.id, { institutionName: department.institution.name, specialtyName: department.specialty.name, isArray: isMedicalArrayProfile, siblingCount: department.siblingDepartmentCount });
  const experienceCount = departmentExperienceReviews.length + surveyExperiences.length + residentSurvey.quotes.length;
  const recommendation = experienceRecommendation(departmentExperienceReviews, surveyExperiences);

  const metricRecord = (metricKey: string) =>
    profileExternalMetrics.find(
      (metric) =>
        metric.metricKey === metricKey && metric.sourceName !== "DEMO",
    );
  const isMedicalArrayDemo =
    department.medicalArray?.publicationSourceUrl === "DEMO";
  const arrayActiveResidentValues = arrayDepartments.map(
    (arrayDepartment) =>
      arrayDepartment.residentsCount ??
      importedMetricNumber(
        arrayDepartment.metrics,
        "מספר_מתמחים",
        "residentsCount",
        "activeResidentsCount",
      ),
  );
  const arraySpecialistValues = arrayDepartments.map((arrayDepartment) =>
    importedMetricNumber(
      arrayDepartment.metrics,
      "מספר_בכירים",
      "seniorPhysiciansCount",
    ),
  );
  const arrayExpectedOpeningValues = arrayDepartments.map((arrayDepartment) => {
    const metricValue = importedMetricNumber(
      arrayDepartment.metrics,
      "צפי תקנים חדשים ב2026",
      "expectedOpenings2026",
    );
    const yearlyValue =
      latestYearlyMetric(
        arrayDepartment.yearlyMetrics,
        "מספר מתמחים חדשים 2026",
        { year: 2026 },
      )?.value ?? null;

    return metricValue ?? yearlyValue;
  });
  const arrayExpectedOpeningRanges = arrayDepartments.map((arrayDepartment) =>
    parseMetricRange(
      findImportedMetric(
        arrayDepartment.metrics,
        "צפי תקנים חדשים ב2026",
        "expectedOpenings2026",
      )?.rawValue,
    ),
  );
  const arrayActiveResidentsCalculation = duplicateAwareArrayMetricCalculation(
    arrayActiveResidentValues,
    arrayDepartmentCount,
    arrayDepartmentPhysicalFlags,
  );
  const arraySpecialistsCalculation = duplicateAwareArrayMetricCalculation(
    arraySpecialistValues,
    arrayDepartmentCount,
    arrayDepartmentPhysicalFlags,
  );
  const arrayExpectedOpeningsCalculation = duplicateAwareArrayMetricCalculation(
    arrayExpectedOpeningValues,
    arrayDepartmentCount,
    arrayDepartmentPhysicalFlags,
  );
  const arrayExpectedOpeningsRangeCalculation =
    duplicateAwareArrayRangeCalculation(
      arrayExpectedOpeningRanges,
      arrayDepartmentCount,
    );
  const arrayActiveResidentsTotal = arrayActiveResidentsCalculation.rawTotal;
  const arraySpecialistsTotal = arraySpecialistsCalculation.rawTotal;
  const arrayExpectedOpeningsTotal = arrayExpectedOpeningsCalculation.rawTotal;
  const arrayActiveResidentsAverage = isMedicalArrayProfile
    ? arrayActiveResidentsCalculation.correctedCalculation
    : null;
  const arraySpecialistsAverage = isMedicalArrayProfile
    ? arraySpecialistsCalculation.correctedCalculation
    : null;
  const arrayExpectedOpeningsAverage = isMedicalArrayProfile
    ? arrayExpectedOpeningsCalculation.correctedCalculation
    : null;
  const arrayNewResidentsCalculations = isMedicalArrayProfile
    ? Array.from(
        new Set(
          arrayDepartments.flatMap((arrayDepartment) =>
            arrayDepartment.yearlyMetrics
              .filter((metric) => metric.metricKey === "newResidents")
              .map((metric) => metric.year),
          ),
        ),
      )
        .sort((left, right) => right - left)
        .map((year) => {
          const calculation = duplicateAwareArrayMetricCalculation(
            arrayDepartments.map(
              (arrayDepartment) =>
                latestYearlyMetric(
                  arrayDepartment.yearlyMetrics,
                  "newResidents",
                  { year },
                )?.value ?? null,
            ),
            arrayDepartmentCount,
            arrayDepartmentPhysicalFlags,
          );

          return { year, calculation };
        })
    : [];
  const arrayNewResidentsRows = arrayNewResidentsCalculations
    .map(({ year, calculation }) => {
      const value =
        calculation.correctedCalculation === null
          ? null
          : Number(calculation.correctedCalculation.toFixed(1));

      return value === null
        ? null
        : {
            year,
            value,
            rawValue: formatMetricNumber(value),
          };
    })
    .filter(
      (row): row is { year: number; value: number; rawValue: string | null } =>
        Boolean(row),
    );
  const activeResidentsMetric = metricRecord("activeResidentsCount");
  const importedActiveResidents = importedMetricNumber(
    importedDepartmentMetrics,
    "מספר_מתמחים",
    "residentsCount",
    "activeResidentsCount",
  );
  const activeResidents = isMedicalArrayProfile
    ? {
        value: formatMetricNumber(arrayActiveResidentsAverage),
        source: "hospital" as MetricSource,
      }
    : importedActiveResidents !== null
      ? { value: importedActiveResidents, source: "hospital" as MetricSource }
      : department.residentsCount !== null &&
          department.residentsCount !== undefined
        ? {
            value: department.residentsCount,
            source: "hospital" as MetricSource,
          }
        : activeResidentsMetric
          ? {
              value: activeResidentsMetric.value,
              source: sourceFromName(activeResidentsMetric.sourceName),
            }
          : null;
  const specialistsMetric = metricRecord("seniorPhysiciansCount");
  const importedSpecialists = importedMetricNumber(
    importedDepartmentMetrics,
    "מספר_בכירים",
    "seniorPhysiciansCount",
  );
  const specialists = isMedicalArrayProfile
    ? {
        value: formatMetricNumber(arraySpecialistsAverage),
        source: "hospital" as MetricSource,
      }
    : importedSpecialists !== null
      ? { value: importedSpecialists, source: "hospital" as MetricSource }
      : specialistsMetric
        ? {
            value: specialistsMetric.value,
            source: sourceFromName(specialistsMetric.sourceName),
          }
        : null;
  const medianDurationMetric = metricRecord("medianResidencyDurationMonths");
  const importedMedianDuration = findImportedMetric(
    importedDepartmentMetrics,
    "משך_ממוצע_בפועל",
    "actualAverageDuration",
    "medianResidencyDurationMonths",
  );
  const medianDuration = department.medianResidencyLength
    ? {
        value: department.medianResidencyLength,
        source: "hospital" as MetricSource,
      }
    : importedMedianDuration
      ? {
          value: formatImportedMetricValue(importedMedianDuration),
          source: "moh" as MetricSource,
        }
      : medianDurationMetric
        ? {
            value: `${medianDurationMetric.value} חודשים`,
            source: sourceFromName(medianDurationMetric.sourceName),
          }
        : null;
  const academicValues = departmentAcademicValues(importedDepartmentMetrics);
  const specialtyBoardStageA = findImportedMetric(importedSpecialtyMetrics, "מעבר_שלב_א", "boardStageAPassRate");
  const specialtyExamMetaA = specialtyMetricMetadata(dataExplanations, "מעבר_שלב_א", "boardStageAPassRate");
  const specialtyExamMetaB = specialtyMetricMetadata(dataExplanations, "מעבר_שלב_ב", "boardStageBPassRate");
  const specialtyBoardStageB = findImportedMetric(importedSpecialtyMetrics, "מעבר_שלב_ב", "boardStageBPassRate");
  const openingsCount = department.residencyOpenings.reduce(
    (sum, opening) => sum + (opening.openingsCount ?? 0),
    0,
  );
  const openAlexResearchMetrics = (missingPermanentDetails ? [] : department.researchMetrics).filter(
    (metric) => metric.source === "OpenAlex",
  );
  const profileHeads: ProfileManagerRow[] = missingPermanentDetails ? [] : isMedicalArrayProfile
    ? arrayDepartments.map((arrayDepartment): ProfileManagerRow => {
        const departmentEmails = splitContactEmails(
          arrayDepartment.publicContactEmail,
        );
        const departmentEmail =
          departmentEmails.length > 0 ? departmentEmails.join(", ") : null;
        const departmentName = formatDepartmentDisplayName(
          arrayDepartment.name,
          arrayDepartment.specialty.name,
        );
        const primaryHead = arrayDepartment.heads[0] ?? null;

        return {
          id: primaryHead?.id ?? `missing-${arrayDepartment.id}`,
          name: primaryHead?.name ?? null,
          title: primaryHead?.title ?? "מנהל/ת מחלקה",
          role: primaryHead?.role ?? null,
          departmentName,
          email: departmentEmail,
          phone: arrayDepartment.publicContactPhone,
          singleEmailFallback: departmentEmails.length === 1,
        };
      })
    : department.heads.map(
        (head): ProfileManagerRow => ({
          ...head,
          departmentName: department.name,
          email: contactEmails.length === 1 ? contactEmails[0] : null,
          phone: department.publicContactPhone,
          singleEmailFallback: contactEmails.length === 1,
        }),
      );
  const latestAnyOpenAlexResearchMetric = openAlexResearchMetrics[0] ?? null;
  const latestOpenAlexResearchMetric =
    openAlexResearchMetrics.find(
      (metric) =>
        !metric.needsMapping && typeof metric.publicationsCount === "number",
    ) ??
    openAlexResearchMetrics.find((metric) => !metric.needsMapping) ??
    null;
  const hIndexEstimate = hIndexEstimateFromRaw(
    latestOpenAlexResearchMetric?.rawResponseJson,
  );
  const openAlexDebugTooltip = latestOpenAlexResearchMetric
    ? `הערכת פעילות מחקרית לפי OpenAlex. רמת ביטחון: ${latestOpenAlexResearchMetric.confidenceScore ?? "לא צוינה"}.`
    : latestAnyOpenAlexResearchMetric?.needsMapping
      ? "חסר מיפוי OpenAlex למחלקה או לתחום. ניתן להשלים מיפוי ולרענן מדדי מחקר באדמין."
      : "לא נמצאה רשומת OpenAlex למחלקה. ניתן להריץ רענון מדדי מחקר מהאדמין.";
  const publicationMetric = findImportedMetric(
    importedDepartmentMetrics,
    "מספר פרסומים מחלקתי",
    "departmentalPublicationsCount",
  );
  const expectedOpeningsDepartmentMetric = findImportedMetric(
    importedDepartmentMetrics,
    "צפי תקנים חדשים ב2026",
    "expectedOpenings2026",
  );
  const expectedOpeningsYearlyMetric = latestYearlyMetric(
    importedDepartmentYearlyMetrics,
    "מספר מתמחים חדשים 2026",
    {
      year: 2026,
    },
  );
  const officialDurationMetric = findImportedMetric(
    importedDepartmentMetrics,
    "משך_התמחות_רשמי",
    "משך_התמחות_רשמי (שנים)",
    "officialResidencyDuration",
  );
  const actualDurationMetric = findImportedMetric(
    importedDepartmentMetrics,
    "משך_ממוצע_בפועל",
    "actualAverageDuration",
    "medianResidencyDurationMonths",
  );
  const specialtyActualDurationMetric = findImportedMetric(
    importedSpecialtyMetrics,
    "משך_ממוצע_בפועל",
    "actualAverageDuration",
    "medianResidencyDurationMonths",
  );
  const departmentActualDurationYears =
    durationYearsFromMetric(actualDurationMetric) ??
    durationYearsFromText(medianDuration?.value);
  const nationalActualDurationYears = durationYearsFromMetric(
    specialtyActualDurationMetric,
  );
  const departmentWaitingMetric = findImportedMetric(importedDepartmentMetrics, ...NATIONAL_WAITING_KEYS);
  const usesNationalWaiting = permanentDepartment && !departmentWaitingMetric;
  const medianWaitingMetric = departmentWaitingMetric ?? (permanentDepartment ? findImportedMetric(importedSpecialtyMetrics, ...NATIONAL_WAITING_KEYS) : null);
  const womenPercentMetric = findImportedMetric(
    importedDepartmentMetrics,
    "אחוז_נשים",
    "womenPercent",
  );
  const menPercentMetric = findImportedMetric(
    importedDepartmentMetrics,
    "אחוז_גברים",
    "menPercent",
  );
  const burnoutDepartmentMetric = findImportedMetric(
    importedDepartmentMetrics,
    "מדד_שחיקה",
    "burnoutIndex",
  );
  const burnoutSpecialtyMetric = findImportedMetric(
    importedSpecialtyMetrics,
    "מדד_שחיקה",
    "burnoutIndex",
  );
  const burnoutMetric = burnoutDepartmentMetric ?? burnoutSpecialtyMetric;
  const burnoutMetricType = burnoutDepartmentMetric
    ? "נתון מחלקתי"
    : "נתון ארצי לתחום";
  const womenPercent =
    (typeof womenPercentMetric?.value === "number"
      ? womenPercentMetric.value
      : null) ?? genderPercentFromText(department.genderBalance, "women");
  const menPercent =
    (typeof menPercentMetric?.value === "number"
      ? menPercentMetric.value
      : null) ?? genderPercentFromText(department.genderBalance, "men");
  const genderLastUpdated =
    womenPercentMetric?.lastUpdated ?? menPercentMetric?.lastUpdated ?? null;
  const hasContactPerson =
    !isMedicalArrayProfile &&
    Boolean(
      department.contactName ||
        contactEmails.length > 0 ||
        department.publicContactPhone,
    );
  const firstDepartmentYearlyMetric = latestYearlyMetric(
    importedDepartmentYearlyMetrics,
    "מספר מתמחים חדשים 2024",
    {
      beforeYear: 2026,
    },
  );
  const acceptanceDepartmentRows = acceptanceMetricInputs
    .map((input) => {
      const metric = findImportedMetric(
        importedDepartmentMetrics,
        ...input.keys,
      );
      if (!metric || typeof metric.value !== "number") return null;
      const displayValue = formatImportedMetricValue(metric);
      if (displayValue === null) return null;

      return {
        label: input.label.replace("מצאו ", ""),
        value: metric.value,
        displayValue,
        lastUpdated: metric.lastUpdated,
      };
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
  const acceptanceSpecialtyRows = acceptanceMetricInputs
    .map((input) => {
      const metric = findImportedMetric(
        importedSpecialtyMetrics,
        ...input.keys,
      );
      if (!metric || typeof metric.value !== "number") return null;
      const displayValue = formatImportedMetricValue(metric);
      if (displayValue === null) return null;

      return {
        label: input.label.replace("מצאו ", ""),
        value: metric.value,
        displayValue,
        lastUpdated: metric.lastUpdated,
      };
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row));
  const acceptanceDistributionRows =
    acceptanceDepartmentRows.length > 0
      ? acceptanceDepartmentRows
      : acceptanceSpecialtyRows;
  const acceptanceDistributionType =
    acceptanceDepartmentRows.length > 0 ? "נתון מחלקתי" : "נתון ארצי לתחום";
  const acceptanceDistributionLastUpdated = acceptanceDistributionRows.find(
    (row) => row.lastUpdated,
  )?.lastUpdated;
  const residentsMeta = departmentMetricMetadata(
    dataExplanations,
    "מספר_מתמחים",
    "residentsCount",
  );
  const seniorPhysiciansMeta = departmentMetricMetadata(
    dataExplanations,
    "מספר_בכירים",
    "seniorPhysiciansCount",
  );
  const expectedOpeningsMeta = departmentMetricMetadata(
    dataExplanations,
    "צפי תקנים חדשים ב2026",
    "expectedOpenings2026",
  );
  const officialDurationMeta = departmentMetricMetadata(
    dataExplanations,
    "משך_התמחות_רשמי",
    "משך_התמחות_רשמי (שנים)",
    "officialResidencyDuration",
  );
  const actualDurationMeta = departmentMetricMetadata(
    dataExplanations,
    "משך_ממוצע_בפועל",
    "actualAverageDuration",
  );
  const medianWaitingMeta = departmentMetricMetadata(
    dataExplanations,
    "זמן_המתנה_חציוני_לתקן",
    "medianWaitingTime",
  );
  const acceptanceDepartmentMeta = departmentMetricMetadata(
    dataExplanations,
    "מספר המתקבלים שדיווחו שמצאו מיד התמחות",
    "acceptedImmediatelyReports",
  );
  const acceptanceSpecialtyMeta = specialtyMetricMetadata(
    dataExplanations,
    "מספר המתקבלים שדיווחו שמצאו מיד התמחות",
    "acceptedImmediatelyReports",
  );
  const acceptanceDisplayMeta =
    acceptanceDepartmentRows.length > 0
      ? acceptanceDepartmentMeta
      : (acceptanceSpecialtyMeta ?? acceptanceDepartmentMeta);
  const genderMeta = departmentMetricMetadata(
    dataExplanations,
    "אחוז_נשים",
    "womenPercent",
  );
  const newResidentsMeta = departmentMetricMetadata(
    dataExplanations,
    "מספר מתמחים חדשים 2024",
    "newResidents",
  );
  const electiveDemandMeta = departmentMetricMetadata(
    dataExplanations,
    "מספר אלקטיביסטים חציוני",
    "medianElectiveDemand",
  );
  const duns100Meta = departmentMetricMetadata(
    dataExplanations,
    "DUNS100",
    "duns100PhysiciansCount",
  );
  const publicationMeta = departmentMetricMetadata(
    dataExplanations,
    "מספר פרסומים מחלקתי",
    "departmentalPublicationsCount",
  );
  const burnoutMeta = departmentMetricMetadata(
    dataExplanations,
    "מדד_שחיקה",
    "burnoutIndex",
  );
  const centerSalaryMeta = departmentMetricMetadata(
    dataExplanations,
    "שכר_לא_פריפריה",
    "centerSalary",
  );
  const peripherySalaryMeta = departmentMetricMetadata(
    dataExplanations,
    "שכר_פריפריה",
    "peripherySalary",
  );
  const salaryGapMeta = departmentMetricMetadata(
    dataExplanations,
    "פער_שכר_פריפריה",
    "peripherySalaryGap",
  );
  const departmentSalaryMetrics = resolveImportedSalaryMetrics(
    importedDepartmentMetrics,
    {
      entityLabel: `${department.institution.name} ${department.name}`,
      logMissing: true,
    },
  );
  const specialtySalaryMetrics = resolveImportedSalaryMetrics(
    importedSpecialtyMetrics,
    {
      entityLabel: department.specialty.name,
      logMissing: true,
    },
  );
  const departmentCenterSalaryMetric = departmentSalaryMetrics.centerSalary;
  const departmentPeripherySalaryMetric =
    departmentSalaryMetrics.peripherySalary;
  const departmentSalaryGapMetric = departmentSalaryMetrics.salaryGap;
  const centerSalaryMetric =
    departmentCenterSalaryMetric ?? specialtySalaryMetrics.centerSalary;
  const peripherySalaryMetric =
    departmentPeripherySalaryMetric ?? specialtySalaryMetrics.peripherySalary;
  const salaryGapMetric =
    departmentSalaryGapMetric ?? specialtySalaryMetrics.salaryGap;
  const salaryMetricType =
    departmentCenterSalaryMetric ||
    departmentPeripherySalaryMetric ||
    departmentSalaryGapMetric
      ? "נתון מחלקתי"
      : "נתון כללי לתחום";
  const editorSource = (keys: string[]) => {
    const rows = isMedicalArrayProfile ? arrayDepartments.flatMap(d => d.metrics) : importedDepartmentMetrics;
    return rows.some(m => keys.includes(m.metricKey) && m.sourceNotes?.includes("עורך מורשה"));
  };
  const residentsEdited = editorSource(["מספר_מתמחים", "residentsCount", "activeResidentsCount"]);
  const seniorsEdited = editorSource(["מספר_בכירים", "seniorPhysiciansCount"]);
  const forecastEdited = editorSource(["צפי תקנים חדשים ב2026", "expectedOpenings2026"]);
  const editedSourceLabel = isMedicalArrayProfile ? "נתוני המחלקות ומקורות הייבוא" : "עדכון מהמחלקה";
  const workforceMetrics: DisplayMetric[] = [
    {
      id: "department-residents-count",
      metricKey: "activeResidents",
      label: isMedicalArrayProfile
        ? "מספר מתמחים ממוצע למחלקה במערך"
        : metricLabelFromMetadata(residentsMeta, "מספר מתמחים"),
      value: activeResidents?.value ?? null,
      missingText: department.id === SHEBA_CARDIOLOGY_ID ? "הנתון לא סופק" : undefined,
      sourceLabel: residentsEdited ? editedSourceLabel : metadataSourceLabel(residentsMeta, "משרד הבריאות"),
      tooltip: residentsEdited ? (isMedicalArrayProfile ? arrayAverageTooltip : "מספר המתמחים הפעילים כפי שעודכן על ידי המחלקה.") : metadataTooltip(
        residentsMeta,
        isMedicalArrayProfile
          ? arrayAverageTooltip
          : "מספר מתמחים פעילים כרגע במחלקה אשר דיווחו למשרד על התמחותם",
      ),
      metricType: isMedicalArrayProfile ? "ממוצע למחלקה במערך" : "נתון מחלקתי",
      caption: isMedicalArrayProfile
        ? `חושב על בסיס ${arrayDepartmentCount} מחלקות`
        : undefined,
      sourceUrl: residentsEdited ? undefined : residentsMeta?.sourceUrl,
      displayAction: metadataDisplayAction(residentsMeta),
      className: highlightedCardClass(residentsMeta),
    },
    {
      id: "department-senior-physicians",
      metricKey: "seniorPhysiciansCount",
      label: isMedicalArrayProfile
        ? "מספר בכירים ממוצע למחלקה במערך"
        : metricLabelFromMetadata(seniorPhysiciansMeta, "מספר בכירים"),
      value: specialists?.value ?? null,
      sourceLabel: seniorsEdited ? editedSourceLabel : metadataSourceLabel(seniorPhysiciansMeta, "משרד הבריאות"),
      tooltip: seniorsEdited ? (isMedicalArrayProfile ? arrayAverageTooltip : "מספר הבכירים כפי שעודכן על ידי המחלקה.") : metadataTooltip(
        seniorPhysiciansMeta,
        isMedicalArrayProfile
          ? arrayAverageTooltip
          : "מספר הבכירים במחלקה כפי שדווח מהמחלקה",
      ),
      metricType: isMedicalArrayProfile ? "ממוצע למחלקה במערך" : "נתון מחלקתי",
      caption: isMedicalArrayProfile
        ? `חושב על בסיס ${arrayDepartmentCount} מחלקות`
        : undefined,
      sourceUrl: seniorsEdited ? undefined : seniorPhysiciansMeta?.sourceUrl,
      displayAction: metadataDisplayAction(seniorPhysiciansMeta),
      className: highlightedCardClass(seniorPhysiciansMeta),
    },
  ];
  const trainingMetrics: DisplayMetric[] = [
    {
      id: "residency-official-duration",
      metricKey: "residencyDuration",
      label: "משך התמחות רשמי (שנים)",
      value: formatDurationMetricInYears(officialDurationMetric),
      sourceLabel: metadataSourceLabel(
        officialDurationMeta,
        importedSourceLabel(officialDurationMetric, "הר״י"),
      ),
      tooltip: metadataTooltip(
        officialDurationMeta,
        "משך התמחות ע״פ הרשום באתר הר״י",
      ),
      lastUpdated: officialDurationMetric?.lastUpdated,
      sourceUrl: officialDurationMeta?.sourceUrl,
      displayAction: metadataDisplayAction(officialDurationMeta),
    },
    {
      id: "residency-average-duration",
      metricKey: "residencyDuration",
      label: "משך התמחות ממוצע בפועל (שנים)",
      value: actualDurationMetric
        ? formatDurationMetricInYears(actualDurationMetric)
        : formatDurationTextInYears(medianDuration?.value),
      sourceLabel: metadataSourceLabel(
        actualDurationMeta,
        importedSourceLabel(actualDurationMetric, "משרד הבריאות"),
      ),
      tooltip: metadataTooltip(
        actualDurationMeta,
        "משך התמחות מחלקתי, אם סופק ברמת המחלקה.",
      ),
      lastUpdated: actualDurationMetric?.lastUpdated,
      sourceUrl: actualDurationMeta?.sourceUrl,
      displayAction: metadataDisplayAction(actualDurationMeta),
    },
    {
      id: "residency-median-waiting-time",
      metricKey: "medianWaitingTime",
      label: usesNationalWaiting ? 'זמן המתנה — חציון ארצי לתחום' : LICENSE_TO_RESIDENCY_WAIT_TIME_LABEL,
      metricType: usesNationalWaiting ? 'חציון ארצי לתחום — לא נתון מחלקתי' : 'נתון מחלקתי',
      caption: usesNationalWaiting ? 'נתון המחלקה לא סופק; מוצג החציון הארצי של תחום ההתמחות.' : undefined,
      value: usesNationalWaiting
        ? nationalWaitingMedian(importedSpecialtyMetrics, { includeScopeLabel: false })
        : medianWaitingMetric && formatImportedMetricValue(medianWaitingMetric),
      sourceLabel: metadataSourceLabel(
        medianWaitingMeta,
        importedSourceLabel(medianWaitingMetric, "משרד הבריאות"),
      ),
      tooltip: metadataTooltip(
        medianWaitingMeta,
        usesNationalWaiting ? "החציון הארצי בתחום ההתמחות; אינו זמן ההמתנה במחלקה זו. נתון המחלקה לא סופק." : "זמן מקבלת רישיון עד תחילת התמחות לפי נתון מחלקתי מיובא.",
      ),
      lastUpdated: medianWaitingMetric?.lastUpdated,
      sourceUrl: medianWaitingMeta?.sourceUrl,
      displayAction: metadataDisplayAction(medianWaitingMeta),
      lowPriority: true,
    },
  ];
  const expectedOpeningsValue = isMedicalArrayProfile
    ? (arrayExpectedOpeningsRangeCalculation.displayedRange ??
      formatMetricNumber(arrayExpectedOpeningsAverage))
    : expectedOpeningsDepartmentMetric
      ? formatImportedMetricValue(expectedOpeningsDepartmentMetric)
      : expectedOpeningsYearlyMetric
        ? formatImportedMetricValue(expectedOpeningsYearlyMetric)
        : null;
  const expectedOpeningsSourceLabel = importedSourceLabel(
    expectedOpeningsDepartmentMetric ?? expectedOpeningsYearlyMetric,
    "מספר המתמחים שאמורים לסיים השנה ע״ב אורך ההתמחות החציוני",
  );
  const electiveDemandMetric = findImportedMetric(
    importedDepartmentMetrics,
    "מספר אלקטיביסטים חציוני",
    "medianElectiveDemand",
  );
  const importedDuns100Metric = findImportedMetric(
    importedDepartmentMetrics,
    "DUNS100",
    "duns100PhysiciansCount",
  );
  const externalDuns100Metric = metricRecord("duns100PhysiciansCount");
  const duns100Value = importedDuns100Metric
    ? formatImportedMetricValue(importedDuns100Metric)
    : externalDuns100Metric
      ? externalDuns100Metric.value
      : null;
  const duns100LastUpdated =
    importedDuns100Metric?.lastUpdated ?? externalDuns100Metric?.updatedAt;
  const duns100SourceLabel = importedDuns100Metric
    ? importedSourceLabel(importedDuns100Metric, "DUNS100")
    : externalDuns100Metric
      ? sourceLabelFromExternalMetricSource(externalDuns100Metric.sourceName)
      : "DUNS100";
  const aboutSectionTitle = isMedicalArrayProfile
    ? "אודות המערך"
    : "אודות המחלקה";
  const dataSectionTitle = isMedicalArrayProfile
    ? "נתונים ומדדים במערך"
    : "נתונים ומדדים מרכזיים";
  const experienceSectionTitle = "חוות דעת מהמחלקה";
  const managersSectionTitle = isMedicalArrayProfile
    ? "אנשי קשר מרכזיים במערך"
    : "אנשי קשר מרכזיים";
  const expectedOpeningsLabel = isMedicalArrayProfile
    ? "טווח מתמחים חדשים צפוי למחלקה במערך ב-2027"
    : metricLabelFromMetadata(
        expectedOpeningsMeta,
        "מספר משרות צפויות להתפנות ב־2027",
      );
  const showProfileDebug =
    process.env.NODE_ENV !== "production" &&
    resolvedSearchParams.debugArray === "1";
  const profileDebug = showProfileDebug
    ? {
        requestedSlug: slug,
        requestedDepartmentId: departmentId,
        resolvedEntityType: isMedicalArrayProfile ? "array" : "department",
        specialtyName: department.specialty.name,
        hospitalName: department.institution.name,
        arrayDepartmentCount,
        underlyingDepartments: arrayDepartments.map((arrayDepartment) => ({
          id: arrayDepartment.id,
          name: formatDepartmentDisplayName(
            arrayDepartment.name,
            arrayDepartment.specialty.name,
          ),
          rawName: arrayDepartment.name,
          manager: arrayDepartment.heads[0]?.name ?? null,
          email: arrayDepartment.publicContactEmail ?? null,
          phone: arrayDepartment.publicContactPhone ?? null,
        })),
        heroTitleRendered: profileTitle,
        sectionTitlesRendered: [
          aboutSectionTitle,
          dataSectionTitle,
          experienceSectionTitle,
          managersSectionTitle,
        ],
        metricLabelsRendered: [
          workforceMetrics[0].label,
          expectedOpeningsLabel,
          workforceMetrics[1].label,
          isMedicalArrayProfile
            ? "מתמחים חדשים ממוצע למחלקה במערך לפי שנה"
            : "מתמחים חדשים לפי שנה",
        ],
        rawTotalMetrics: {
          activeResidents: arrayActiveResidentsTotal,
          expectedOpenings2026: arrayExpectedOpeningsTotal,
          seniorPhysicians: arraySpecialistsTotal,
          newResidentsByYear: arrayNewResidentsCalculations.map(
            ({ year, calculation }) => ({
              year,
              rawTotal: calculation.rawTotal,
              displayedAverage:
                calculation.correctedCalculation === null
                  ? null
                  : Number(calculation.correctedCalculation.toFixed(1)),
              denominator: arrayDepartmentCount,
            }),
          ),
        },
        arrayMetricCalculations: {
          activeResidents: arrayActiveResidentsCalculation,
          expectedOpenings2026: arrayExpectedOpeningsCalculation,
          expectedOpenings2026Range: arrayExpectedOpeningsRangeCalculation,
          seniorPhysicians: arraySpecialistsCalculation,
          newResidentsByYear: arrayNewResidentsCalculations.map(
            ({ year, calculation }) => ({
              year,
              ...calculation,
            }),
          ),
        },
        displayedDividedMetrics: {
          activeResidents: activeResidents?.value ?? null,
          expectedOpenings2026: expectedOpeningsValue,
          seniorPhysicians: specialists?.value ?? null,
          newResidentsByYear: arrayNewResidentsRows,
        },
      }
    : null;
  const publicationsValue =
    latestOpenAlexResearchMetric?.publicationsCount ??
    (publicationMetric ? formatImportedMetricValue(publicationMetric) : null);
  const publicationsSourceLabel = latestOpenAlexResearchMetric
    ? "OpenAlex"
    : importedSourceLabel(publicationMetric, "משרד הבריאות");
  const publicationsLastUpdated =
    latestOpenAlexResearchMetric?.lastUpdated ??
    latestAnyOpenAlexResearchMetric?.lastUpdated ??
    publicationMetric?.lastUpdated;
  const newResidentsSourceLabel = importedSourceLabel(
    firstDepartmentYearlyMetric,
    "משרד הבריאות",
  );
  const specialtyOverviewHref = `/departments?specialty=${department.specialty.id}`;
  const hasMultipleDepartmentsInHospitalSpecialty =
    department.siblingDepartmentCount > 1;

  const profileKpiCandidates: DisplayMetric[] = [workforceMetrics[0], hasMetricValue(trainingMetrics[0].value) ? trainingMetrics[0] : trainingMetrics[1], trainingMetrics[2], {
    id: "expected-openings", metricKey: "expectedOpenings", label: expectedOpeningsLabel, value: expectedOpeningsValue,
    sourceLabel: forecastEdited ? editedSourceLabel : metadataSourceLabel(expectedOpeningsMeta, expectedOpeningsSourceLabel),
    tooltip: forecastEdited ? (isMedicalArrayProfile ? expectedOpeningsArrayTooltip : "צפי התקנים שהוזן על ידי המחלקה לשנת 2027.") : metadataTooltip(expectedOpeningsMeta, isMedicalArrayProfile ? expectedOpeningsArrayTooltip : "צפי משרות המבוסס על המתמחים שאמורים לסיים השנה לפי אורך ההתמחות החציוני."),
    metricType: isMedicalArrayProfile ? "הערכה למחלקה במערך" : "נתון מחלקתי",
    caption: isMedicalArrayProfile ? `חושב על בסיס ${arrayDepartmentCount} מחלקות` : undefined,
    sourceUrl: forecastEdited ? undefined : expectedOpeningsMeta?.sourceUrl, displayAction: metadataDisplayAction(expectedOpeningsMeta),
  }];
  const profileKpis = profileKpiCandidates.filter(metric => hasMetricValue(metric.value));
  const missingProfileKpis = [workforceMetrics[0], ...(sourceVisibility.ima ? [trainingMetrics[0]] : []), trainingMetrics[2], profileKpiCandidates[3]].filter(metric => !hasMetricValue(metric.value));

  const hasGenderData = womenPercent !== null || menPercent !== null;
  const profileGenderCard = (<GenderBalanceCard
                    womenPercent={womenPercent}
                    menPercent={menPercent}
                    sourceLabel={metadataSourceLabel(
                      genderMeta,
                      importedSourceLabel(
                        womenPercentMetric ?? menPercentMetric,
                        "משרד הבריאות",
                      ),
                    )}
                    tooltip={metadataTooltip(
                      genderMeta,
                      "התפלגות מגדרית מחלקתית, אם סופקה.",
                    )}
                    lastUpdated={genderLastUpdated}
                    sourceUrl={genderMeta?.sourceUrl}
                    displayAction={metadataDisplayAction(genderMeta)}
                  />);

  const profileMissingSummary = (missingProfileKpis.length > 0 || !hasGenderData) && <div className="profile-missing-summary"><p>נתונים שטרם סופקו</p><div>{!hasGenderData && profileGenderCard}{missingProfileKpis.map(metric => <DataMetricCard key={metric.id} {...metric} />)}</div></div>;

  return (
    <MetricExplanationProvider
      context={{
        specialtyId: department.specialty.id,
        departmentId: department.id,
      }}
      overrides={metricExplanationOverrides}
      isAdmin={session?.role === "admin"}
    >
      <PageShell className="profile-page space-y-5 py-6">
        {profileDebug ? (
          <script
            id="department-profile-debug"
            type="application/json"
            dangerouslySetInnerHTML={{ __html: safeJsonForHtml(profileDebug) }}
          />
        ) : null}
        <nav aria-label="פירורי לחם" className="breadcrumb">
          <Link href="/departments">חיפוש מחלקות</Link>
          <span aria-hidden="true">/</span>
          <span>{department.institution.name}</span>
        </nav>
        <section className="profile-hero profile-identity">
          {contributionDetails.length > 0 && <div className="profile-contribution">
            <DepartmentContributionBanner departments={contributionDetails} isArray={isMedicalArrayProfile} />
          </div>}
          <div className="profile-identity-main">
            <InstitutionLogo institution={department.institution} size="lg" />
            <div className="profile-identity-copy">
              <p className="profile-specialty"><ProductIcon name="document" />{department.specialty.name}<span>· {profileTerm}</span></p>
              <h1>{profileTitle}</h1>
              <p className="profile-institution">{department.institution.name}</p>
              <div className="profile-identity-meta"><span><ProductIcon name="location" />{[department.institution.city, region].filter(Boolean).join(" · ")}</span>
                {isMedicalArrayProfile && arrayDepartmentCount > 1 && <span>{arrayDepartmentCount} מחלקות במערך</span>}
                {department.residencyOpenings.length > 0 && <Badge tone="success">משרות פתוחות</Badge>}
                {recommendation.count > 0 && <RatingStars value={recommendation.average} />}
                <a href="#department-experiences">{experienceCount ? `${experienceCount} חוויות מאושרות` : "אין עדיין חוויות מאושרות"}</a>
              </div>
            </div>
          </div>
          <div className="profile-identity-actions">
            <div className="profile-primary-actions">
              {session ? <FavoriteToggleButton departmentId={department.id} departmentSlug={department.slug} initialFavorite={department.isFavorite} saveLabel="שמירה לרשימה" /> : <LoginRequiredBookmarkButton />}
              <DepartmentCompareProfileButton option={compareOption} isAuthenticated={Boolean(session)} />
              <ExperienceCta departments={reviewContext.departments} selectedDepartmentId={department.id} buttonClassName="profile-experience-button" />
            </div>
            <div className="profile-secondary-actions">
              <DepartmentPageActions departmentId={department.id} isAdmin={false} showClaim />
              {department.applicationUrl && <a target="_blank" rel="noopener noreferrer" href={department.applicationUrl}>הגשת מועמדות ↗</a>}
              <details className="profile-report"><summary>דיווח על טעות</summary><DepartmentPageActions departmentId={department.id} isAdmin={false} showMistake /></details>
            </div>
          </div>
        </section>

        {session?.role === "admin" ? (
          <DepartmentPageActions
            departmentId={department.id}
            isAdmin
            showAdminScrape
          />
        ) : null}

        {editorAccess && <div className="flex flex-wrap gap-3"><Link href={`/my-departments/${department.id}#department-description`} className="inline-flex min-h-12 items-center rounded-lg bg-brand-800 px-5 font-bold text-white">עריכת תיאור ופרטי קשר</Link><Link href={`/my-departments/${department.id}#department-metrics`} className="inline-flex min-h-12 items-center rounded-lg border border-brand-100 bg-white px-5 font-bold">עריכת נתוני המחלקה וועדות</Link></div>}
        <DepartmentCommittees departmentIds={arrayDepartments.length ? arrayDepartments.map(d => d.id) : [department.id]} />

        {profileKpis.length > 0 && <section className="profile-kpi-strip" aria-label="נתונים מרכזיים במחלקה">{profileKpis.map(metric => <DataMetricCard key={metric.id} {...metric} />)}</section>}
        <ProfileSectionNav departmentSlug={department.slug} />
        <div className="profile-content">
<Card id="overview" tabIndex={-1} className="rounded-xl !p-4 scroll-mt-36">
              <SectionHeading title={aboutSectionTitle} />
              {isMedicalArrayProfile && <ArrayDepartmentDescriptions departmentIds={arrayDepartments.map(d => d.id)} />}
              {profileDescription || practicalInfo ? (
                <div className="mt-4 space-y-3 text-sm leading-8 text-slate-700">
                  {profileDescription ? <p>{profileDescription}</p> : null}
                  {practicalInfo ? <p>{practicalInfo}</p> : null}
                </div>
              ) : (
                <p className="mt-4 text-sm leading-8 text-slate-500">
                  {MISSING_IMPORTED_VALUE}
                </p>
              )}
              <Link
                href={specialtyOverviewHref}
                className="mt-4 inline-flex rounded-lg border border-brand-100 bg-brand-50 px-4 py-2 text-sm font-black text-brand-900 transition hover:bg-brand-100"
              >
                סקירת תחום ההתמחות
              </Link>
            </Card>
          <Card id="official-data" tabIndex={-1} className="profile-data-section rounded-xl !p-4">
            <SectionHeading title={dataSectionTitle} />
            {isMedicalArrayDemo && <p className="text-sm">כולל נתוני דמו מסומנים</p>}
            <div className="profile-data-layout">
              <YearlyResidentsChart
                  rows={
                    isMedicalArrayProfile
                      ? arrayNewResidentsRows
                      : departmentNewResidentsRows
                  }
                  sourceLabel={metadataSourceLabel(
                    newResidentsMeta,
                    newResidentsSourceLabel,
                  )}
                  lastUpdated={firstDepartmentYearlyMetric?.lastUpdated}
                  sourceUrl={newResidentsMeta?.sourceUrl}
                  displayAction={metadataDisplayAction(newResidentsMeta)}
                  title={
                    isMedicalArrayProfile
                      ? "מתמחים חדשים ממוצע למחלקה במערך לפי שנה"
                      : "מתמחים חדשים לפי שנה"
                  }
                  tooltip={
                    isMedicalArrayProfile
                      ? arrayAverageTooltip
                      : NEW_RESIDENTS_TOOLTIP
                  }
                  metricType={
                    isMedicalArrayProfile ? "ממוצע למחלקה במערך" : "נתון מחלקתי"
                  }
                />
              <div className="profile-demographics">
                {hasGenderData && profileGenderCard}
                <div className="profile-senior-pair">
                  <DataMetricCard {...workforceMetrics[1]} />
                  <DataMetricCard metricKey="professorsAmongSeniors" label="שיעור פרופסורים מתוך הבכירים" value={formatAcademicPercent(academicValues.professorsAmongSeniors)} missingText={ACADEMIC_MISSING_VALUE} sourceLabel="נתון מחלקתי" tooltip="אחוז הרופאים בעלי תואר פרופסור מתוך כלל הרופאים הבכירים במחלקה." caption={isMedicalArrayProfile ? `נתון מחלקתי: ${department.name}` : undefined} />
                </div>
                {session?.role === "admin" && <Link className="profile-metric-edit-link" href={`/admin/departments/${department.id}#academic-metrics`}>עריכת מדדי המחלקה ↗</Link>}
                {isMedicalArrayProfile && <DataMetricCard label="מספר מחלקות במערך" value={arrayDepartmentCount} sourceLabel="בי״ח" metricType="סך הכל במערך" />}
              </div>
            </div>
            {profileMissingSummary}
          </Card>
          <Card id="profile-training" tabIndex={-1} className="profile-training rounded-xl !p-4"><SectionHeading title="מבנה ההתמחות וקבלה" /><div className="profile-training-grid">
            <DurationBenchmarkCard
                    departmentYears={departmentActualDurationYears}
                    nationalYears={nationalActualDurationYears}
                    sourceLabel={metadataSourceLabel(
                      actualDurationMeta,
                      importedSourceLabel(
                        actualDurationMetric ?? specialtyActualDurationMetric,
                        "משרד הבריאות",
                      ),
                    )}
                    tooltip={metadataTooltip(
                      actualDurationMeta,
                      "משך התמחות מחלקתי בהשוואה לממוצע הארצי בתחום.",
                    )}
                    lastUpdated={
                      actualDurationMetric?.lastUpdated ??
                      specialtyActualDurationMetric?.lastUpdated
                    }
                    sourceUrl={actualDurationMeta?.sourceUrl}
                    displayAction={metadataDisplayAction(actualDurationMeta)}
                  />
<AcceptanceDistributionCard
                    rows={acceptanceDistributionRows}
                    sourceLabel={metadataSourceLabel(
                      acceptanceDisplayMeta,
                      "משרד הבריאות",
                    )}
                    tooltip={ACCEPTANCE_DISTRIBUTION_TOOLTIP}
                    metricType={acceptanceDistributionType}
                    lastUpdated={acceptanceDistributionLastUpdated}
                    sourceUrl={acceptanceDisplayMeta?.sourceUrl}
                    displayAction={metadataDisplayAction(acceptanceDisplayMeta)}
                  />
          </div></Card>
          {sourceVisibility.imaExams && <Card id="profile-exams" className="profile-exams rounded-xl !p-4">
            <div className="profile-exam-heading"><SectionHeading title="מעבר בחינות ההתמחות" />{session?.role === "admin" && <Link className="profile-metric-edit-link" href={`/admin/departments/${department.id}#academic-metrics`}>עריכת נתוני המחלקה ↗</Link>}</div>
            <p className="mt-2 text-sm text-slate-600">נתוני התחום מוצגים להשוואה. נתוני המחלקה מוצגים רק אם סופקו בנפרד.</p>
            <div className="profile-exam-comparison">
              <section className="profile-exam-scope profile-exam-scope--specialty" aria-labelledby="specialty-exams-title">
                <h3 id="specialty-exams-title">התחום · {department.specialty.name}</h3><p>נתוני הר״י ברמה הארצית</p>
                <div className="profile-exam-pair">
                  <DataMetricCard metricKey="boardPassA" label="מעבר שלב א׳" value={specialtyBoardStageA ? formatRoundedPercentMetricValue(specialtyBoardStageA) : null} missingText={ACADEMIC_MISSING_VALUE} sourceLabel={importedSourceLabel(specialtyBoardStageA, "הר״י")} tooltip={metadataTooltip(specialtyExamMetaA, "שיעור מעבר שלב א׳ בתחום ההתמחות כולו לפי הר״י. זה אינו שיעור המעבר של המחלקה.")} sourceUrl={specialtyExamMetaA?.sourceUrl} metricType="נתון ארצי לתחום" />
                  <DataMetricCard metricKey="boardPassB" label="מעבר שלב ב׳" value={specialtyBoardStageB ? formatRoundedPercentMetricValue(specialtyBoardStageB) : null} missingText={ACADEMIC_MISSING_VALUE} sourceLabel={importedSourceLabel(specialtyBoardStageB, "הר״י")} tooltip={metadataTooltip(specialtyExamMetaB, "שיעור מעבר שלב ב׳ בתחום ההתמחות כולו לפי הר״י. זה אינו שיעור המעבר של המחלקה.")} sourceUrl={specialtyExamMetaB?.sourceUrl} metricType="נתון ארצי לתחום" />
                </div>
              </section>
              <section className="profile-exam-scope" aria-labelledby="department-exams-title">
                <h3 id="department-exams-title">המחלקה{isMedicalArrayProfile ? ` · ${department.name}` : ""}</h3><p>נתונים מחלקתיים נפרדים</p>
                <div className="profile-exam-pair">
                  <DataMetricCard metricKey="departmentBoardPassA" label="מעבר שלב א׳ במחלקה" value={formatAcademicPercent(academicValues.departmentBoardPassA)} missingText={ACADEMIC_MISSING_VALUE} sourceLabel="נתון מחלקתי" />
                  <DataMetricCard metricKey="departmentBoardPassB" label="מעבר שלב ב׳ במחלקה" value={formatAcademicPercent(academicValues.departmentBoardPassB)} missingText={ACADEMIC_MISSING_VALUE} sourceLabel="נתון מחלקתי" />
                </div>
              </section>
            </div>
          </Card>}
          <div className="profile-career-grid"><Card id="profile-work" tabIndex={-1} className="profile-work rounded-xl !p-4">
              <SectionHeading title="הכשרה ותנאי עבודה" />
              <div className="profile-professional-grid">
                {sourceVisibility.duns100 && <QuickHighlightCard
                  metricKey="duns100PhysiciansCount"
                  label={DUNS100_TITLE}
                  value={duns100Value}
                  sourceLabel={metadataSourceLabel(
                    duns100Meta,
                    duns100SourceLabel,
                  )}
                  tooltip={DUNS100_DESCRIPTION}
                  lastUpdated={duns100LastUpdated}
                  missingText={MISSING_IMPORTED_VALUE}
                  sourceUrl={duns100Meta?.sourceUrl}
                  displayAction={metadataDisplayAction(duns100Meta)}
                />}
                <QuickHighlightCard
                  metricKey="burnoutIndex"
                  label={metricLabelFromMetadata(burnoutMeta, "מדד שחיקה")}
                  value={
                    burnoutMetric
                      ? formatImportedMetricValue(burnoutMetric)
                      : null
                  }
                  sourceLabel={metadataSourceLabel(
                    burnoutMeta,
                    importedSourceLabel(
                      burnoutMetric,
                      "דיווחי מתמחים משרד הבריאות",
                    ),
                  )}
                  tooltip={appendTooltipSentence(
                    metadataTooltip(burnoutMeta, "מדד שחיקה מחלקתי, אם סופק."),
                    BURNOUT_TOOLTIP_SENTENCE,
                  )}
                  metricType={metricTypeFromMetadata(
                    burnoutMeta,
                    burnoutMetricType,
                  )}
                  lastUpdated={burnoutMetric?.lastUpdated}
                  sourceUrl={burnoutMeta?.sourceUrl}
                  displayAction={metadataDisplayAction(burnoutMeta)}
                />
              </div>
            </Card>{sourceVisibility.imaFinance && <div className="profile-salary-panel">
                <SalaryGapHighlight
                  metricType={salaryMetricType}
                  metadata={salaryGapMeta}
                  centerMetric={centerSalaryMetric}
                  peripheryMetric={peripherySalaryMetric}
                  gapMetric={salaryGapMetric}
                />
              </div>}<Card className="profile-research rounded-xl !p-4">
              <SectionHeading title="מחקר ופרסומים" />
              <div className="mt-4 grid grid-cols-2 gap-2">
                <QuickHighlightCard
                  metricKey="departmentalPublicationsCount"
                  label={metricLabelFromMetadata(
                    publicationMeta,
                    "מספר פרסומים",
                  )}
                  value={publicationsValue}
                  sourceLabel={metadataSourceLabel(
                    publicationMeta,
                    publicationsSourceLabel,
                  )}
                  tooltip={metadataTooltip(
                    publicationMeta,
                    openAlexDebugTooltip,
                  )}
                  metricType={
                    latestOpenAlexResearchMetric
                      ? "הערכה מחלקתית"
                      : "נתון מחלקתי"
                  }
                  lastUpdated={publicationsLastUpdated}
                  missingText={MISSING_IMPORTED_VALUE}
                  sourceUrl={publicationMeta?.sourceUrl}
                  displayAction={metadataDisplayAction(publicationMeta)}
                />
                <QuickHighlightCard
                  metricKey="hIndexEstimate"
                  label="h-index"
                  value={hIndexEstimate}
                  sourceLabel="OpenAlex"
                  tooltip={
                    hIndexEstimate !== null
                      ? "אומדן h-index מחלקתי לפי נתונים זמינים ב-OpenAlex."
                      : "לא קיים h-index ברשומת OpenAlex הנוכחית. מוצג רק כאשר הערך נשמר בנתוני המחקר."
                  }
                  metricType="הערכה מחלקתית"
                  lastUpdated={publicationsLastUpdated}
                  missingText={MISSING_IMPORTED_VALUE}
                />
              </div>
              <div className="mt-5">
                <p className="text-sm font-bold text-ink">הזדמנויות מחקר</p>
                <div className="mt-3 space-y-2">
                  {department.researchOpportunities.length === 0 ? (
                    <p className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                      {MISSING_IMPORTED_VALUE}
                    </p>
                  ) : (
                    department.researchOpportunities.map((opportunity) => (
                      <div
                        key={opportunity.id}
                        className="rounded-lg border border-brand-100 bg-brand-50/60 px-3 py-3"
                      >
                        <p className="text-sm font-bold text-ink">
                          {opportunity.title}
                        </p>
                        <p className="mt-2 text-xs leading-6 text-slate-700">
                          {opportunity.summary}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </Card></div>
          <div className="profile-contact-grid"><Card id="profile-contact" tabIndex={-1} className="profile-contact rounded-xl !p-4">
              <SectionHeading title="פרטי התקשרות" />
              <p className="mt-4 font-semibold">{department.institution.name}</p><p className="text-sm text-slate-600">{profileTitle}</p>
              <dl className="profile-contact-list">
                {department.institution.city && <div><dt><ProductIcon name="location"/>מיקום</dt><dd>{department.institution.city}{region ? ` · ${region}` : ""}</dd></div>}
                {department.publicContactPhone && <div><dt><ProductIcon name="phone"/>טלפון</dt><dd><a href={`tel:${department.publicContactPhone}`} dir="ltr">{department.publicContactPhone}</a></dd></div>}
                {contactEmails.length > 0 && <div><dt><ProductIcon name="mail"/>אימייל</dt><dd>{contactEmails.map(email => <a key={email} href={`mailto:${email}`} dir="ltr">{email}</a>)}</dd></div>}
                {websiteUrl && <div><dt><ProductIcon name="building"/>אתר המוסד</dt><dd><a target="_blank" rel="noopener noreferrer" href={websiteUrl}>לאתר המחלקה / המוסד ↗</a></dd></div>}
              </dl>
            </Card>
            {(department.representativeAssignments.length > 0 || profileHeads.some(head => head.name) || Boolean(department.contactName)) && <Card className="profile-people rounded-xl !p-4">
              <SectionHeading title={managersSectionTitle} />
              <div className="mt-5 space-y-3">
                {department.contactName && <div className="profile-person"><ProductIcon name="people"/><div><p className="font-semibold">{department.contactName}</p><p className="text-sm text-slate-600">איש/אשת קשר למחלקה</p></div></div>}
                {department.representativeAssignments.map((assignment) => (
                  <div
                    key={assignment.id}
                    className="flex items-center gap-3 rounded-lg border border-slate-100 bg-white px-3 py-3"
                  >
                    {assignment.user.profileImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={assignment.user.profileImageUrl}
                        alt=""
                        className="h-11 w-11 rounded-lg object-cover"
                      />
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-900">
                        MD
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-ink">
                        {assignment.user.fullName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {assignment.user.representativeProfile?.title ??
                          "נציג/ת מחלקה"}
                      </p>
                    </div>
                  </div>
                ))}
                {profileHeads.filter(head => head.name).map((head) => (
                  <div
                    key={head.id}
                    className="rounded-lg border border-slate-100 bg-white px-3 py-3"
                  >
                    <p className="text-sm font-black text-ink">
                      {isMedicalArrayProfile
                        ? `מנהל/ת מחלקה ${head.departmentName} - `
                        : "מנהל/ת מחלקה - "}
                      {head.name || <EmptyValue />}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {[head.title, head.role, head.departmentName]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {head.email && <p className="mt-2 text-sm"><a href={`mailto:${head.email}`} dir="ltr">{head.email}</a></p>}
                    {head.phone && <p className="text-sm"><a href={`tel:${head.phone}`} dir="ltr">{head.phone}</a></p>}
                  </div>
                ))}
              </div>
            </Card>}</div>
          <Card className="rounded-xl !p-4">
              <div id="department-experiences" tabIndex={-1} className="scroll-mt-36" />
              <DepartmentExperienceTabs
                title={experienceSectionTitle}
                reviews={departmentExperienceReviews}
                surveyExperiences={surveyExperiences}
                residentQuotes={residentSurvey.quotes}
                residentMetrics={<ExternalSurveyView summary={residentSurvey} specialtyName={department.specialty.name} />}
                canReport={Boolean(session)}
                emptyAction={
                  <ExperienceCta
                    departments={reviewContext.departments}
                    selectedDepartmentId={department.id}
                    buttonClassName="inline-flex items-center justify-center rounded-lg border border-brand-200 bg-brand-50 px-5 py-2.5 text-sm font-bold text-brand-800 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                  />
                }
              />
            </Card>
        </div>
      </PageShell>
    </MetricExplanationProvider>
  );
}
