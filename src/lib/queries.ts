import { PERMANENT_DEPARTMENT_IDS, isPermanentDepartment, NATIONAL_WAITING_KEYS, nationalWaitingMedian, permanentDepartmentDataSelect, permanentDepartmentDisplay, PERMANENT_MISSING_DETAILS } from '@/lib/permanent-departments';
import { getDepartmentContributions } from '@/server/department-editors/contributions';
import { summarizeContributions, compareContributingDepartments } from '@/lib/department-contribution';
import {
  ContentStatus,
  OpportunityStatus,
  OpeningApplicationStatus,
  OpeningType,
  Prisma,
  ReviewSourceType,
  RoleKey,
  SubmissionStatus,
  UploadedFileCategory,
  VerificationStatus
} from "@prisma/client";
import {
  APPLICATION_STATUS_LABELS,
  OPENING_TYPE_LABELS
} from "@/lib/constants";
import { prisma } from "@/lib/prisma";
import { publicPrisma } from "@/lib/server/source-visibility";
import { calculateDemandBenchmark, DEMAND_METRIC_KEYS } from "@/lib/demand-benchmark";
import {
  publicDataCache,
  PUBLIC_DATA_CACHE_TAGS
} from "@/lib/public-data-cache";
import { departmentNewResidentsRowsFromYearlyMetrics } from "@/lib/department-yearly-residents";
import {
  duplicateAwareArrayMetricContributionAverage,
  type ArrayMetricContributionRow
} from "@/lib/array-metric-aggregation";
import {
  effectiveHospitalFilterId,
  getEffectiveHospitalAssignmentForDepartment,
  getEffectiveHospitalNameForDepartment,
  normalizeEffectiveHospitalText
} from "@/lib/effective-hospital";
import {
  calculateSpecialtyMetrics,
  defaultSpecialtyDashboardMetrics,
  normalizeMetricKeys
} from "@/lib/specialty-metrics";
import type { MetricDisplayMetadata } from "@/lib/metric-display";
import {
  CANONICAL_PUBLIC_REGIONS,
  normalizePublicRegion,
  resolveCanonicalInstitutionRegion
} from "@/lib/regions";
import { normalizeDepartmentNameSubDepartment } from "@/lib/department-normalization";
import { metricFieldDefinitions, resolveImportedMetric } from "@/lib/imported-metric-resolver";
import { isSpreadsheetErrorValue, missingImportedDataText } from "@/lib/spreadsheet-errors";
import { getOpenAlexMappingStatus } from "@/lib/server/openalex-research";
import { getMetricExplanationOverrides } from "@/lib/server/metric-explanation-overrides";
import { average, formatDepartmentDisplayName } from "@/lib/utils";
import { resolveCanonicalDepartmentSlug } from "@/server/department-catalog";
import { recommendationSummary, combineRecommendations } from "@/lib/experience-recommendation";

const publishedReviewSelect = {
  id: true,
  reviewerType: true,
  displayName: true,
  isAnonymous: true,
  teachingQuality: true,
  workAtmosphere: true,
  seniorsApproachability: true,
  researchExposure: true,
  lifestyleBalance: true,
  overallRecommendation: true,
  pros: true,
  cons: true,
  tips: true,
  publishedAt: true,
  submission: {
    select: {
      roleDetails: true
    }
  }
} satisfies Prisma.ReviewSelect;

const openingCriteriaSelect = {
  researchImportance: true,
  departmentElectiveImportance: true,
  departmentInternshipImportance: true,
  residentSelectionInfluence: true,
  specialistSelectionInfluence: true,
  departmentHeadInfluence: true,
  medicalSchoolInfluence: true,
  recommendationsImportance: true,
  personalFitImportance: true,
  previousDepartmentExperienceImportance: true,
  notes: true,
  whatWeAreLookingFor: true
} satisfies Prisma.OpeningAcceptanceCriteriaSelect;

const publicImportedDepartmentWhere = {
  OR: [{ id: { in: PERMANENT_DEPARTMENT_IDS } }, { importStableKey: { not: null } }]
} satisfies Prisma.DepartmentWhereInput;

const ACTIVE_RESIDENTS_METRIC_KEYS = [
  "מספר_מתמחים",
  "residentsCount",
  "activeResidentsCount"
];
const ACTIVE_RESIDENTS_METRIC_KEY_SET = new Set(ACTIVE_RESIDENTS_METRIC_KEYS);
const ACTIVE_RESIDENTS_ZERO_RAW_VALUES = [
  "0",
  "0.0",
  "0.00",
  "0.000",
  "00",
  "00.0",
  "00.00"
];

const EFFECTIVE_HOSPITAL_METRIC_KEYS = [
  "תת מחלקה",
  "subDepartment",
  "sub_department"
];

const DIRECTORY_CARD_METRIC_KEYS = Array.from(
  new Set([
    ...ACTIVE_RESIDENTS_METRIC_KEYS,
    ...EFFECTIVE_HOSPITAL_METRIC_KEYS,
    "boardStageAPassRate",
    "inherited_boardStageAPassRate",
    "boardStageBPassRate",
    "inherited_boardStageBPassRate",
    "צפי תקנים חדשים ב2026",
    "צפי משרות חדשות ב2026",
    "expectedOpenings2026",
    "DUNS100",
    "duns100PhysiciansCount",
    "מספר_בכירים",
    "seniorPhysiciansCount",
    "מספר פרסומים מחלקתי",
    "departmentalPublicationsCount"
  ])
);

const COMPARISON_DEPARTMENT_METRIC_KEYS = Array.from(
  new Set([
    ...ACTIVE_RESIDENTS_METRIC_KEYS,
    ...EFFECTIVE_HOSPITAL_METRIC_KEYS,
    "משך_ממוצע_בפועל",
    "actualAverageDuration",
    "medianResidencyDurationMonths",
    "צפי תקנים חדשים ב2026",
    "expectedOpenings2026",
    "זמן_המתנה_חציוני_לתקן",
    "medianWaitingTime"
  ])
);

const SPECIALTY_DASHBOARD_DEPARTMENT_METRIC_KEYS = Array.from(
  new Set([
    ...ACTIVE_RESIDENTS_METRIC_KEYS,
    ...EFFECTIVE_HOSPITAL_METRIC_KEYS,
    ...DEMAND_METRIC_KEYS,
    ...Object.values(metricFieldDefinitions).flatMap((definition) => [
      ...definition.importedKeys,
      ...definition.dbKeys,
      ...("legacyKeys" in definition ? definition.legacyKeys : [])
    ])
  ])
);

const compactDepartmentMetricSelect = {
  sourceNotes: true,
  metricKey: true,
  value: true,
  rawValue: true,
  unit: true,
  label: true,
  lastUpdated: true
} satisfies Prisma.DepartmentMetricSelect;

const publicOptionMetricWhere = {
  OR: [
    {
      metricKey: {
        in: [...ACTIVE_RESIDENTS_METRIC_KEYS, ...EFFECTIVE_HOSPITAL_METRIC_KEYS]
      }
    },
    {
      label: {
        in: ["תת מחלקה"]
      }
    }
  ]
} satisfies Prisma.DepartmentMetricWhereInput;

const directoryMetricWhere = {
  OR: [
    {
      metricKey: {
        in: DIRECTORY_CARD_METRIC_KEYS
      }
    },
    {
      label: {
        in: ["תת מחלקה"]
      }
    }
  ]
} satisfies Prisma.DepartmentMetricWhereInput;

const comparisonMetricWhere = {
  OR: [
    {
      metricKey: {
        in: COMPARISON_DEPARTMENT_METRIC_KEYS
      }
    },
    {
      label: {
        in: ["תת מחלקה"]
      }
    }
  ]
} satisfies Prisma.DepartmentMetricWhereInput;

const specialtyDashboardMetricWhere = {
  OR: [
    {
      metricKey: {
        in: SPECIALTY_DASHBOARD_DEPARTMENT_METRIC_KEYS
      }
    },
    {
      label: {
        in: ["תת מחלקה"]
      }
    }
  ]
} satisfies Prisma.DepartmentMetricWhereInput;

const directoryYearlyMetricWhere = {
  metricKey: "newResidents",
  year: {
    lte: 2026
  }
} satisfies Prisma.DepartmentYearlyMetricWhereInput;

const comparisonYearlyMetricWhere = {
  metricKey: "newResidents",
  year: {
    lte: 2026
  }
} satisfies Prisma.DepartmentYearlyMetricWhereInput;

const compactInstitutionSelect = {
  id: true,
  name: true,
  slug: true,
  type: true,
  city: true,
  region: true,
  coverImageUrl: true
} satisfies Prisma.InstitutionSelect;

const compactSpecialtySelect = {
  id: true,
  name: true,
  slug: true,
  groupAsArray: true
} satisfies Prisma.SpecialtySelect;

const publicDepartmentOptionInstitutionSelect = {
  id: true,
  name: true,
  slug: true,
  type: true
} satisfies Prisma.InstitutionSelect;

const publicDepartmentFilterInstitutionSelect = {
  id: true,
  name: true,
  slug: true,
  type: true,
  city: true,
  region: true
} satisfies Prisma.InstitutionSelect;

const publicDepartmentOptionSpecialtySelect = {
  id: true,
  name: true,
  slug: true
} satisfies Prisma.SpecialtySelect;

const directoryReviewSelect = {
  teachingQuality: true,
  lifestyleBalance: true,
  researchExposure: true,
  seniorsApproachability: true,
  overallRecommendation: true,
  submission: {
    select: {
      roleDetails: true
    }
  }
} satisfies Prisma.ReviewSelect;

const publicDepartmentOptionSelect = {
  id: true,
  slug: true,
  name: true,
  importStableKey: true,
  residentsCount: true,
  metrics: {
    where: publicOptionMetricWhere,
    select: {
      metricKey: true,
      label: true,
      rawValue: true,
      value: true
    }
  },
  institution: {
    select: publicDepartmentOptionInstitutionSelect
  },
  specialty: {
    select: publicDepartmentOptionSpecialtySelect
  }
} satisfies Prisma.DepartmentSelect;

const publicDepartmentFilterSelect = {
  ...publicDepartmentOptionSelect,
  institution: {
    select: publicDepartmentFilterInstitutionSelect
  }
} satisfies Prisma.DepartmentSelect;

const nonzeroResidentCountWhere = {
  NOT: {
    OR: [
      {
        residentsCount: 0
      },
      {
        metrics: {
          some: {
            metricKey: {
              in: ACTIVE_RESIDENTS_METRIC_KEYS
            },
            OR: [
              {
                value: 0
              },
              {
                rawValue: {
                  in: ACTIVE_RESIDENTS_ZERO_RAW_VALUES
                }
              }
            ]
          }
        }
      }
    ]
  }
} satisfies Prisma.DepartmentWhereInput;

const publicDisplayableResidentCountWhere = {
  OR: [{ id: { in: PERMANENT_DEPARTMENT_IDS } }, nonzeroResidentCountWhere]
} satisfies Prisma.DepartmentWhereInput;

const HIDDEN_PUBLIC_SPECIALTY_NAMES = [
  "מינהל רפואי",
  "המינהל הרפואי",
  "מנהל רפואי",
  "Medical Administration"
];

const HIDDEN_PUBLIC_SPECIALTY_NORMALIZED_NAMES = new Set(
  HIDDEN_PUBLIC_SPECIALTY_NAMES.map(normalizeHebrewCatalogName)
);

function isPublicSpecialtyName(name: string) {
  return !HIDDEN_PUBLIC_SPECIALTY_NORMALIZED_NAMES.has(normalizeHebrewCatalogName(name));
}

function isNextProductionBuildPhase() {
  return process.env.NEXT_PHASE === "phase-production-build";
}

export const publicVisibleDepartmentWhere = {
  AND: [
    publicImportedDepartmentWhere,
    publicDisplayableResidentCountWhere,
    {
      specialty: {
        is: {
          name: {
            notIn: HIDDEN_PUBLIC_SPECIALTY_NAMES
          }
        }
      }
    }
  ]
} satisfies Prisma.DepartmentWhereInput;

export function hasDisplayableResidentCount(department: {
  id?: string;
  residentsCount?: number | null;
  metrics?: Array<{ metricKey?: string | null; value?: number | null; rawValue?: string | null }>;
}) {
  return getPublicDepartmentVisibility(department).isPublic;
}

function parseActiveResidentsCount(value: string | number | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  const normalized = (value ?? "")
    .normalize("NFKC")
    .replace(/^\ufeff/, "")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .trim();

  if (!normalized || isSpreadsheetErrorValue(normalized)) return null;

  const numericText = normalized
    .replace(/,/g, "")
    .replace(/%/g, "")
    .replace(/[₪$]/g, "")
    .trim();

  if (!/^[+-]?\d+(?:\.\d+)?$/.test(numericText)) return null;

  const parsed = Number(numericText);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getPublicDepartmentVisibility(department: {
  id?: string;
  residentsCount?: number | null;
  metrics?: Array<{ metricKey?: string | null; value?: number | null; rawValue?: string | null }>;
}) {
  const sources: Array<{
    source: string;
    metricKey: string;
    value: number;
  }> = [];
  const directResidentsCount = parseActiveResidentsCount(department.residentsCount);

  if (directResidentsCount !== null) {
    sources.push({
      source: "Department.residentsCount",
      metricKey: "residentsCount",
      value: directResidentsCount
    });
  }

  for (const metric of department.metrics ?? []) {
    if (!metric.metricKey || !ACTIVE_RESIDENTS_METRIC_KEY_SET.has(metric.metricKey)) continue;

    const value = parseActiveResidentsCount(metric.value);
    const rawValue = parseActiveResidentsCount(metric.rawValue);
    const parsedValue = value ?? rawValue;

    if (parsedValue === null) continue;

    sources.push({
      source: value !== null ? "DepartmentMetric.value" : "DepartmentMetric.rawValue",
      metricKey: metric.metricKey,
      value: parsedValue
    });
  }

  const zeroSource = sources.find((source) => source.value === 0);
  const positiveSource = sources.find((source) => source.value > 0);

  return {
    isPublic: isPermanentDepartment(department.id) || !zeroSource,
    parsedActiveResidents: zeroSource?.value ?? positiveSource?.value ?? null,
    zeroSource: zeroSource ?? null,
    positiveSource: positiveSource ?? null,
    sources
  };
}

type PublicDepartmentHospitalInput = {
  name?: string | null;
  importStableKey?: string | null;
  residentsCount?: number | null;
  metrics?: Array<{
    metricKey: string;
    label?: string | null;
    rawValue?: string | null;
    value?: number | null;
  }>;
  institution: {
    id: string;
    name: string;
    slug?: string | null;
    type?: "HOSPITAL" | "HMO";
    city?: string | null;
    region?: string | null;
    coverImageUrl?: string | null;
    websiteUrl?: string | null;
  };
  specialty?: {
    name?: string | null;
  } | null;
};

function effectiveHospitalNameForPublicDepartment(department: PublicDepartmentHospitalInput) {
  return getEffectiveHospitalNameForDepartment(department);
}

function effectiveHospitalAssignmentForPublicDepartment(department: PublicDepartmentHospitalInput) {
  return getEffectiveHospitalAssignmentForDepartment(department);
}

function countsAsPhysicalDepartmentForPublicGroup(department: PublicDepartmentHospitalInput) {
  return effectiveHospitalAssignmentForPublicDepartment(department).countsAsPhysicalDepartment;
}

function publicInstitutionFilterValues(department: PublicDepartmentHospitalInput) {
  const assignment = effectiveHospitalAssignmentForPublicDepartment(department);
  const values = [
    assignment.effectiveHospitalName,
    effectiveHospitalFilterId(assignment.effectiveHospitalName)
  ];

  if (!assignment.isReassigned) {
    values.push(department.institution.id, department.institution.name);
  }

  return values.map(normalizeEffectiveHospitalText);
}

function departmentMatchesPublicInstitutionFilter(
  department: PublicDepartmentHospitalInput,
  selectedInstitutionValues: string[] | undefined
) {
  if (!selectedInstitutionValues?.length) return true;

  const acceptedValues = new Set(publicInstitutionFilterValues(department));
  return selectedInstitutionValues
    .map(normalizeEffectiveHospitalText)
    .some((value) => acceptedValues.has(value));
}

function publicInstitutionRegionForDepartment(department: PublicDepartmentHospitalInput) {
  return resolveInstitutionRegion({
    ...department.institution,
    name: effectiveHospitalNameForPublicDepartment(department)
  });
}

function publicInstitutionForDepartment<T extends PublicDepartmentHospitalInput>(department: T) {
  const effectiveName = effectiveHospitalNameForPublicDepartment(department);

  return {
    ...department.institution,
    id: effectiveHospitalFilterId(effectiveName),
    name: effectiveName,
    slug: department.institution.slug ?? null,
    type: department.institution.type ?? "HOSPITAL",
    city: department.institution.city ?? null,
    coverImageUrl: department.institution.coverImageUrl ?? null,
    region: publicInstitutionRegionForDepartment(department)
  };
}

function publicDepartmentSearchHospitalTerms(department: PublicDepartmentHospitalInput) {
  const assignment = effectiveHospitalAssignmentForPublicDepartment(department);
  return assignment.isReassigned
    ? [assignment.effectiveHospitalName]
    : [department.institution.name, assignment.effectiveHospitalName, ...(/פוריה/.test(department.institution.name) ? ['מרכז רפואי צפון', 'המרכז הרפואי צפון'] : [])];
}

const dataExplanationSelect = {
  sheet: true,
  criterion: true,
  normalizedCriterion: true,
  metricKey: true,
  readableLabel: true,
  explanation: true,
  sourceLabel: true,
  sourceLinkPolicy: true,
  sourceUrl: true,
  displayAction: true,
  displayMode: true,
  visualType: true,
  isHidden: true,
  isHighlighted: true,
  isNationalMetric: true
} satisfies Prisma.DataExplanationSelect;

function toMetricDisplayMetadata(
  row: Prisma.DataExplanationGetPayload<{ select: typeof dataExplanationSelect }>
): MetricDisplayMetadata {
  return {
    sheet: row.sheet as MetricDisplayMetadata["sheet"],
    criterion: row.criterion,
    normalizedCriterion: row.normalizedCriterion,
    metricKey: row.metricKey,
    readableLabel: row.readableLabel,
    explanation: row.explanation,
    sourceLabel: row.sourceLabel,
    sourceLinkPolicy: row.sourceLinkPolicy,
    sourceUrl: row.sourceUrl,
    displayAction: row.displayAction,
    displayMode: row.displayMode,
    visualType: row.visualType as MetricDisplayMetadata["visualType"],
    isHidden: row.isHidden,
    isHighlighted: row.isHighlighted,
    isNationalMetric: row.isNationalMetric
  };
}

async function getManagedDepartments(userId: string) {
  const assignments = await prisma.representativeAssignment.findMany({
    where: {
      userId
    },
    select: {
      departmentId: true,
      department: {
        select: {
          institutionId: true
        }
      }
    }
  });

  if (assignments.length === 0) {
    return [];
  }

  return prisma.department.findMany({
    where: {
      id: {
        in: assignments.map((assignment) => assignment.departmentId)
      }
    },
    select: {
      id: true,
      institutionId: true
    }
  });
}

function numberFromRoleDetails(
  roleDetails: Prisma.JsonValue | null | undefined,
  key: string
) {
  if (!roleDetails || typeof roleDetails !== "object" || Array.isArray(roleDetails)) {
    return 0;
  }

  const jsonObject = roleDetails as Record<string, unknown>;
  const value = jsonObject[key];
  return typeof value === "number" ? value : 0;
}

function averageClinicalExposure(
  reviews: Array<{
    submission?: {
      roleDetails: Prisma.JsonValue | null;
    } | null;
  }>
) {
  const numbers = reviews
    .map((review) => numberFromRoleDetails(review.submission?.roleDetails, "clinicalExposure"))
    .filter((value) => value > 0);

  return average(numbers);
}

function canonicalDepartmentSlugForRecord(input: {
  id?: string | null;
  slug: string;
  name: string;
  institution: {
    slug: string;
  };
  specialty: {
    slug: string;
  };
}) {
  const canonicalSlug = resolveCanonicalDepartmentSlug({
    institutionSlug: input.institution.slug,
    specialtySlug: input.specialty.slug,
    departmentName: input.name
  });

  return canonicalSlug || input.slug || (input.id ? `department-${input.id}` : "department");
}

export const ISRAEL_REGIONS = CANONICAL_PUBLIC_REGIONS;

export { normalizePublicRegion };

export function resolveInstitutionRegion(institution: { name?: string | null; city?: string | null; region?: string | null }) {
  return resolveCanonicalInstitutionRegion(institution);
}

function normalizeHebrewCatalogName(value: string) {
  return value
    .normalize("NFKC")
    .replace(/[\u0591-\u05C7]/g, "")
    .replace(/[״"׳']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const DIRECTORY_ARRAY_SPECIALTY_NAMES = new Set(
  [
    "רפואה פנימית",
    "רפואת ילדים",
    "יילוד וגינקולוגיה",
    "כירורגיה כללית"
  ].map(normalizeHebrewCatalogName)
);

export function isRequiredMedicalArraySpecialty(specialtyName: string) {
  const normalizedName = normalizeHebrewCatalogName(specialtyName);

  return (
    DIRECTORY_ARRAY_SPECIALTY_NAMES.has(normalizedName) ||
    normalizedName.includes("פנימית") ||
    normalizedName.includes("ילדים") ||
    normalizedName.includes("יילוד") ||
    normalizedName.includes("גינקולוגיה") ||
    normalizedName.includes("נשים") ||
    normalizedName.includes("כירורגיה כללית")
  );
}

export function requiredMedicalArraySpecialtyDisplayName(specialtyName: string) {
  const normalizedName = normalizeHebrewCatalogName(specialtyName);

  if (normalizedName.includes("פנימית")) {
    return "רפואה פנימית";
  }

  if (normalizedName.includes("ילדים")) {
    return "רפואת ילדים";
  }

  if (
    normalizedName.includes("יילוד") ||
    normalizedName.includes("גינקולוגיה") ||
    normalizedName.includes("נשים")
  ) {
    return "יילוד וגינקולוגיה";
  }

  if (normalizedName.includes("כירורגיה כללית")) {
    return "כירורגיה כללית";
  }

  return specialtyName;
}

function averagePresentNumber(values: Array<number | null | undefined>) {
  const presentValues = values.filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value)
  );

  if (presentValues.length === 0) {
    return null;
  }

  return presentValues.reduce((sum, value) => sum + value, 0) / presentValues.length;
}

function sumPresentNumber(values: Array<number | null | undefined>) {
  const presentValues = values.filter(
    (value): value is number => typeof value === "number" && Number.isFinite(value)
  );

  return presentValues.length > 0
    ? presentValues.reduce((sum, value) => sum + value, 0)
    : null;
}

function duplicateAwareArrayMetricAverage(
  values: Array<number | null | undefined>,
  denominator: number
) {
  return duplicateAwareArrayMetricContributionAverage(
    values.map((value) => ({ value })),
    denominator
  );
}

function duplicateAwareArrayContributionAverage(
  rows: ArrayMetricContributionRow[],
  denominator: number
) {
  return duplicateAwareArrayMetricContributionAverage(rows, denominator);
}

type MetricRange = {
  min: number;
  max: number;
  raw: string;
};

function parseMetricRange(value: string | null | undefined): MetricRange | null {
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
    raw: value
  };
}

function formatRangeNumber(value: number) {
  return value.toLocaleString("he-IL", { maximumFractionDigits: 2 });
}

function duplicateAwareArrayMetricRangeDisplay(
  ranges: Array<MetricRange | null>,
  denominator: number
) {
  const presentRanges = ranges.filter((range): range is MetricRange => Boolean(range));
  if (presentRanges.length === 0) return null;

  const duplicatedAcrossAllRows =
    denominator > 1 &&
    presentRanges.length === denominator &&
    presentRanges.every(
      (range) =>
        Math.abs(range.min - presentRanges[0].min) < 0.000001 &&
        Math.abs(range.max - presentRanges[0].max) < 0.000001
    );
  const displayedRange = duplicatedAcrossAllRows
    ? {
        min: presentRanges[0].min / denominator,
        max: presentRanges[0].max / denominator
      }
    : {
        min: presentRanges.reduce((sum, range) => sum + range.min, 0) / presentRanges.length,
        max: presentRanges.reduce((sum, range) => sum + range.max, 0) / presentRanges.length
      };

  return `${formatRangeNumber(displayedRange.min)} - ${formatRangeNumber(displayedRange.max)}`;
}

function getDepartmentSlugVariants(slug: string) {
  const decodedSlug = decodeURIComponent(slug).trim().replace(/^\/+|\/+$/g, "");
  const normalizedHyphenSlug = decodedSlug.replace(/-+/g, "-");

  return Array.from(new Set([decodedSlug, normalizedHyphenSlug])).filter(Boolean);
}

function importedMetricValue(
  metrics: Array<{ metricKey: string; value: number | null; rawValue?: string | null }>,
  ...metricKeys: string[]
) {
  const [fieldOrKey, ...aliases] = metricKeys;
  if (!fieldOrKey) return null;

  const metric = resolveImportedMetric(metrics, fieldOrKey, { aliases });
  return metric?.value ?? null;
}

function externalMetricValue(
  metrics: Array<{ metricKey: string; value: number | null; sourceName?: string | null; approved?: boolean }>,
  sourceName: string,
  ...metricKeys: string[]
) {
  const metric = metrics.find(
    (item) =>
      metricKeys.includes(item.metricKey) &&
      item.sourceName === sourceName &&
      item.approved !== false &&
      typeof item.value === "number" &&
      Number.isFinite(item.value)
  );

  return metric?.value ?? null;
}

function latestYearlyMetricValue(
  metrics: Array<{ metricKey: string; year: number; value: number | null }>,
  metricKey: string,
  options: { beforeYear?: number; year?: number } = {}
) {
  return metrics
    .filter((metric) => metric.metricKey === metricKey && typeof metric.value === "number")
    .filter((metric) => (options.year ? metric.year === options.year : true))
    .filter((metric) => (options.beforeYear ? metric.year < options.beforeYear : true))
    .sort((left, right) => right.year - left.year)[0]?.value ?? null;
}

export async function resolveDepartmentBySlugOrFallback(
  slug: string,
  departmentId?: string | null
) {
  const slugVariants = getDepartmentSlugVariants(slug);
  const departmentSelect = {
    id: true,
    slug: true,
    name: true,
    importStableKey: true,
    institutionId: true,
    specialtyId: true,
    institution: {
      select: {
        slug: true
      }
    },
    specialty: {
      select: {
        name: true,
        slug: true
      }
    }
  } satisfies Prisma.DepartmentSelect;

  async function canonicalForHiddenDepartment(input: {
    id: string;
    institutionId: string;
    specialtyId: string;
    name: string;
    specialty: { name: string; slug: string };
  }) {
    const normalizedSubDepartment = normalizeDepartmentNameSubDepartment(input.name, input.specialty.name);
    const candidates = await prisma.department.findMany({
      where: {
        institutionId: input.institutionId,
        specialtyId: input.specialtyId,
        ...publicVisibleDepartmentWhere
      },
      select: {
        ...departmentSelect,
        _count: {
          select: {
            metrics: true,
            yearlyMetrics: true
          }
        }
      }
    });
    const canonical = candidates
      .filter((candidate) =>
        normalizeDepartmentNameSubDepartment(candidate.name, candidate.specialty.name) === normalizedSubDepartment
      )
      .sort((left, right) =>
        (right._count.metrics * 10 + right._count.yearlyMetrics) -
        (left._count.metrics * 10 + left._count.yearlyMetrics)
      )[0];

    if (!canonical || canonical.id === input.id) return null;

    return {
      ...canonical,
      slug: canonicalDepartmentSlugForRecord(canonical)
    };
  }

  if (departmentId) {
    const departmentById = await prisma.department.findFirst({
      where: {
        id: departmentId,
        ...publicVisibleDepartmentWhere
      },
      select: departmentSelect
    });

    if (departmentById) {
      return {
        ...departmentById,
        slug: canonicalDepartmentSlugForRecord(departmentById)
      };
    }

    const hiddenDepartmentById = await prisma.department.findUnique({
      where: {
        id: departmentId
      },
      select: departmentSelect
    });

    return hiddenDepartmentById?.importStableKey === null
      ? canonicalForHiddenDepartment(hiddenDepartmentById)
      : null;
  }

  const directDepartmentBySlug = await prisma.department.findFirst({
    where: {
      ...publicVisibleDepartmentWhere,
      OR: slugVariants.map((variant) => ({ slug: variant }))
    },
    select: departmentSelect
  });

  if (directDepartmentBySlug) {
    return {
      ...directDepartmentBySlug,
      slug: canonicalDepartmentSlugForRecord(directDepartmentBySlug)
    };
  }

  const departmentCandidates = await prisma.department.findMany({
    where: publicVisibleDepartmentWhere,
    select: departmentSelect
  });

  const matchedDepartment = departmentCandidates.find((department) => {
    const canonicalSlug = canonicalDepartmentSlugForRecord(department);

    return slugVariants.some(
      (variant) => variant === department.slug || variant === canonicalSlug
    );
  });

  if (!matchedDepartment) {
    const hiddenDepartmentBySlug = await prisma.department.findFirst({
      where: {
        importStableKey: null,
        OR: slugVariants.map((variant) => ({ slug: variant }))
      },
      select: departmentSelect
    });

    return hiddenDepartmentBySlug ? canonicalForHiddenDepartment(hiddenDepartmentBySlug) : null;
  }

  return {
    ...matchedDepartment,
    slug: canonicalDepartmentSlugForRecord(matchedDepartment)
  };
}

export async function getHomePageData() {
  const [featuredDepartments, latestReviews, featuredOpenings, latestResearchOpportunities, stats] =
    await Promise.all([
      publicPrisma.department.findMany({
        where: publicVisibleDepartmentWhere,
        include: {
          fieldOverrides: permanentDepartmentDataSelect.fieldOverrides,
          institution: true,
          specialty: true,
          reviews: {
            select: {
              overallRecommendation: true
            }
          },
          researchOpportunities: {
            where: {
              contentStatus: ContentStatus.PUBLISHED
            },
            select: {
              id: true
            }
          },
          residencyOpenings: {
            where: {
              contentStatus: ContentStatus.PUBLISHED,
              status: {
                in: [OpportunityStatus.OPEN, OpportunityStatus.UPCOMING]
              }
            },
            include: {
              acceptanceCriteria: {
                select: openingCriteriaSelect
              }
            }
          }
        },
        orderBy: {
          updatedAt: "desc"
        },
        take: 4
      }),
      publicPrisma.review.findMany({
        where: {
          department: {
            is: publicVisibleDepartmentWhere
          }
        },
        select: {
          ...publishedReviewSelect,
          department: {
            select: {
              id: true,
              name: true,
              slug: true,
              institution: {
                select: {
                  name: true,
                  slug: true
                }
              },
              specialty: {
                select: {
                  name: true,
                  slug: true
                }
              }
            }
          }
        },
        orderBy: {
          publishedAt: "desc"
        },
        take: 4
      }),
      publicPrisma.residencyOpening.findMany({
        where: {
          contentStatus: ContentStatus.PUBLISHED,
          status: {
            in: [OpportunityStatus.OPEN, OpportunityStatus.UPCOMING]
          },
          department: {
            is: publicVisibleDepartmentWhere
          }
        },
        include: {
          department: {
            include: {
              institution: true,
              specialty: true
            }
          },
          acceptanceCriteria: {
            select: openingCriteriaSelect
          },
          _count: {
            select: {
              applications: true
            }
          }
        },
        orderBy: [{ isImmediate: "desc" }, { committeeDate: "asc" }, { publishedAt: "desc" }],
        take: 5
      }),
      publicPrisma.researchOpportunity.findMany({
        where: {
          contentStatus: ContentStatus.PUBLISHED,
          department: {
            is: publicVisibleDepartmentWhere
          }
        },
        include: {
          department: {
            include: {
              institution: true
            }
          }
        },
        orderBy: {
          publishedAt: "desc"
        },
        take: 4
      }),
      publicPrisma.$transaction([
        publicPrisma.institution.count({
          where: {
            departments: {
              some: publicVisibleDepartmentWhere
            }
          }
        }),
        publicPrisma.department.count({
          where: publicVisibleDepartmentWhere
        }),
        publicPrisma.review.count({
          where: {
            department: {
              is: publicVisibleDepartmentWhere
            }
          }
        }),
        publicPrisma.residencyOpening.count({
          where: {
            contentStatus: ContentStatus.PUBLISHED,
            status: {
              in: [OpportunityStatus.OPEN, OpportunityStatus.UPCOMING]
            },
            department: {
              is: publicVisibleDepartmentWhere
            }
          }
        })
      ])
    ]);

  return {
    featuredDepartments: featuredDepartments.map(permanentDepartmentDisplay).map((department) => ({
      id: department.id,
      slug: canonicalDepartmentSlugForRecord(department),
      name: formatDepartmentDisplayName(department.name, department.specialty.name, department.institution.name),
      institutionName: department.institution.name,
      city: department.institution.city,
      region: resolveInstitutionRegion(department.institution),
      coverImageUrl: department.coverImageUrl ?? department.institution.coverImageUrl,
      specialtyName: department.specialty.name,
      shortSummary: department.shortSummary,
      reviewCount: department.reviews.length,
      averageOverall: average(department.reviews.map((review) => review.overallRecommendation)),
      hasResearch: department.researchOpportunities.length > 0,
      hasOpenResidency: department.residencyOpenings.length > 0,
      residentsCount: department.residentsCount,
      medianResidencyLength: department.medianResidencyLength,
      genderBalance: department.genderBalance,
      educationLocationBreakdown: department.educationLocationBreakdown,
      shlavAlephPassRate: department.shlavAlephPassRate,
      shlavBetPassRate: department.shlavBetPassRate,
      candidatePreferences: department.candidatePreferences
    })),
    latestReviews: latestReviews.map((review) => ({
      ...review,
      department: {
        ...review.department,
        name: formatDepartmentDisplayName(review.department.name, review.department.specialty.name, review.department.institution.name),
        slug: canonicalDepartmentSlugForRecord({
          slug: review.department.slug,
          name: review.department.name,
          institution: {
            slug: review.department.institution.slug
          },
          specialty: {
            slug: review.department.specialty.slug
          }
        })
      }
    })),
    featuredOpenings,
    latestResearchOpportunities,
    stats: {
      institutions: stats[0],
      departments: stats[1],
      publishedReviews: stats[2],
      officialOpenings: stats[3]
    }
  };
}

const getPublicDepartmentOptions = publicDataCache(
    "getDepartmentOptions-lev-hasharon-v1-radiology-campuses-20261216",
    async () => {
      if (isNextProductionBuildPhase()) return [];

      const departments = await publicPrisma.department.findMany({
        where: publicVisibleDepartmentWhere,
        select: publicDepartmentOptionSelect,
        orderBy: [{ institution: { name: "asc" } }, { name: "asc" }]
      });

      return departments.filter(hasDisplayableResidentCount).map(toPublicDepartmentOption);
    },
    [
      PUBLIC_DATA_CACHE_TAGS.departments,
      PUBLIC_DATA_CACHE_TAGS.options
    ]
);

export async function getDepartmentOptions() {
  // Do not persist the build-only empty fallback in the shared runtime cache.
  if (isNextProductionBuildPhase()) return [];
  return getPublicDepartmentOptions();
}

const getCachedSignupDepartmentOptions = publicDataCache(
  "getSignupDepartmentOptions-v1-radiology-campuses-20261216",
  async () => {
    if (isNextProductionBuildPhase()) return [];

    // Registration describes a person's current or previous workplace. Directory
    // visibility (including zero residents and hidden specialties) is not an
    // eligibility rule. Retain the imported catalog boundary to exclude legacy
    // placeholders, and the existing hospital mapping to preserve affiliations.
    const departments = await publicPrisma.department.findMany({
      where: publicImportedDepartmentWhere,
      select: publicDepartmentOptionSelect,
      orderBy: [{ institution: { name: "asc" } }, { name: "asc" }]
    });

    return departments.map(toPublicDepartmentOption);
  },
  [PUBLIC_DATA_CACHE_TAGS.departments, PUBLIC_DATA_CACHE_TAGS.options]
);

export async function getSignupDepartmentOptions() {
  if (isNextProductionBuildPhase()) return [];
  return getCachedSignupDepartmentOptions();
}

function toPublicDepartmentOption(department: Prisma.DepartmentGetPayload<{ select: typeof publicDepartmentOptionSelect }>) {
  const institution = publicInstitutionForDepartment(department);

  return {
    id: department.id,
    slug: canonicalDepartmentSlugForRecord(department),
    name: formatDepartmentDisplayName(department.name, department.specialty.name, department.institution.name),
    institution: {
      id: institution.id,
      name: institution.name,
      type: institution.type
    },
    specialty: {
      id: department.specialty.id,
      name: department.specialty.name
    }
  };
}

function toDirectoryFilterDepartment(
  department: Prisma.DepartmentGetPayload<{ select: typeof publicDepartmentFilterSelect }>
) {
  const option = toPublicDepartmentOption(department);

  return {
    id: option.id,
    name: option.name,
    institution: {
      id: option.institution.id,
      name: option.institution.name
    },
    specialty: option.specialty
  };
}

const getDirectoryFiltersCached = publicDataCache(
    "getDirectoryFilters-lev-hasharon-v1-radiology-campuses-20261216",
    async () => {
      if (isNextProductionBuildPhase()) {
        return {
          institutions: [],
          specialties: [],
          departments: [],
          regions: ISRAEL_REGIONS
        };
      }

      const [specialties, departmentRows] = await Promise.all([
        publicPrisma.specialty.findMany({
          where: {
            AND: [
              {
                name: {
                  notIn: HIDDEN_PUBLIC_SPECIALTY_NAMES
                }
              },
              {
                departments: {
                  some: publicVisibleDepartmentWhere
                }
              }
            ]
          },
          select: {
            id: true,
            name: true
          },
          orderBy: {
            name: "asc"
          }
        }),
        publicPrisma.department.findMany({
          where: publicVisibleDepartmentWhere,
          select: publicDepartmentFilterSelect,
          orderBy: [{ institution: { name: "asc" } }, { name: "asc" }]
        })
      ]);
      const publicDepartments = departmentRows.filter(hasDisplayableResidentCount);
      const institutionMap = new Map<
        string,
        {
          id: string;
          name: string;
          type: "HOSPITAL" | "HMO";
          region: string;
        }
      >();

      for (const department of publicDepartments) {
        const institution = publicInstitutionForDepartment(department);
        if (!institutionMap.has(institution.id)) {
          institutionMap.set(institution.id, {
            id: institution.id,
            name: institution.name,
            type: institution.type,
            region: institution.region
          });
        }
      }

      return {
        institutions: Array.from(institutionMap.values()).sort((left, right) =>
          left.name.localeCompare(right.name, "he")
        ),
        specialties: Array.from(
          specialties
            .filter((specialty) => isPublicSpecialtyName(specialty.name))
            .reduce<Map<string, (typeof specialties)[number]>>((unique, specialty) => {
              const normalizedName = normalizeHebrewCatalogName(specialty.name);
              if (!unique.has(normalizedName)) {
                unique.set(normalizedName, specialty);
              }

              return unique;
            }, new Map())
            .values()
        ),
        departments: publicDepartments.map(toDirectoryFilterDepartment),
        regions: ISRAEL_REGIONS
      };
    },
    [
      PUBLIC_DATA_CACHE_TAGS.departments,
      PUBLIC_DATA_CACHE_TAGS.directory,
      PUBLIC_DATA_CACHE_TAGS.options
    ]
);

export async function getDirectoryFilters() {
  return getDirectoryFiltersCached();
}

async function getPublicDirectoryData(
  filters: {
    search?: string;
    institutions?: string[];
    specialties?: string[];
    regions?: string[];
    institutionTypes?: Array<"HOSPITAL" | "HMO">;
    hasOpenPositions?: boolean;
    hasResearch?: boolean;
    hasReviews?: boolean;
    sort?: "recommended" | "rating" | "reviews" | "openings" | "research";
    prioritizeOpenings?: boolean;
    prioritizeCommittee?: boolean;
    researchPriority?: number;
    electivePriority?: number;
    lifestylePriority?: number;
    teachingPriority?: number;
    seniorsPriority?: number;
    clinicalPriority?: number;
    searchAcrossSpecialties?: boolean;
  }
) {
  if (isNextProductionBuildPhase()) {
    return [];
  }

  const selectedSpecialtyId = filters.specialties?.[0];

  if (!selectedSpecialtyId && !filters.searchAcrossSpecialties) {
    return [];
  }

  const departments = await publicPrisma.department.findMany({
    where: {
      AND: [
        publicVisibleDepartmentWhere,
        selectedSpecialtyId && !filters.searchAcrossSpecialties
          ? {
              specialtyId: selectedSpecialtyId
            }
          : {},
        filters.institutionTypes?.length
          ? {
              institution: {
                type: {
                  in: filters.institutionTypes
                }
              }
            }
          : {},
        filters.hasOpenPositions
          ? {
              residencyOpenings: {
                some: {
                  contentStatus: ContentStatus.PUBLISHED,
                  status: {
                    in: [OpportunityStatus.OPEN, OpportunityStatus.UPCOMING]
                  }
                }
              }
            }
          : {},
        filters.hasResearch
          ? {
              researchOpportunities: {
                some: {
                  contentStatus: ContentStatus.PUBLISHED
                }
              }
            }
          : {},
        filters.hasReviews
          ? {
              reviews: {
                some: {}
              }
            }
          : {}
      ]
    },
    select: {
      id: true,
      slug: true,
      name: true,
      importStableKey: true,
      residentsCount: true,
      newResidentsThisYear: true,
      shlavAlephPassRate: true,
      shlavBetPassRate: true,
      shortSummary: true,
      coverImageUrl: true,
      dataLastUpdated: true,
      ...permanentDepartmentDataSelect,
      institutionId: true,
      specialtyId: true,
      institution: {
        select: compactInstitutionSelect
      },
      specialty: {
        select: { ...compactSpecialtySelect, metrics: { where: { metricKey: { in: ["מעבר_שלב_א", "מעבר_שלב_ב", "boardStageAPassRate", "boardStageBPassRate", ...NATIONAL_WAITING_KEYS] } }, select: compactDepartmentMetricSelect } }
      },
      medicalArray: {
        select: {
          id: true,
          slug: true,
          name: true
        }
      },
      reviews: {
        select: directoryReviewSelect
      },
      committees: { where: { active: true }, select: { date: true } },
      residencyOpenings: {
        where: {
          contentStatus: ContentStatus.PUBLISHED,
          status: {
            in: [OpportunityStatus.OPEN, OpportunityStatus.UPCOMING]
          }
        },
        select: {
          committeeDate: true,
          acceptanceCriteria: {
            select: {
              researchImportance: true,
              departmentElectiveImportance: true,
              departmentInternshipImportance: true
            }
          }
        }
      },
      researchOpportunities: {
        where: {
          contentStatus: ContentStatus.PUBLISHED
        },
        select: {
          id: true
        }
      },
      externalMetrics: {
        where: {
          approved: true
        },
        select: {
          metricKey: true,
          value: true,
          sourceName: true,
          approved: true
        }
      },
      metrics: {
        where: directoryMetricWhere,
        select: compactDepartmentMetricSelect
      },
      yearlyMetrics: {
        where: directoryYearlyMetricWhere,
        select: {
          metricKey: true,
          year: true,
          value: true,
          rawValue: true,
          unit: true
        },
        orderBy: {
          year: "desc"
        }
      },
      researchMetrics: {
        where: {
          source: "OpenAlex",
          needsMapping: false
        },
        select: {
          year: true,
          publicationsCount: true,
          confidenceScore: true,
          isAmbiguous: true
        },
        orderBy: {
          year: "desc"
        },
        take: 1
      }
    },
    orderBy: [{ institution: { name: "asc" } }, { name: "asc" }]
  });

  const publicDepartments = departments.map(permanentDepartmentDisplay).filter(hasDisplayableResidentCount);
  const searchedDepartments = filters.search
    ? publicDepartments.filter((department) => {
        const displayName = formatDepartmentDisplayName(department.name, department.specialty.name, department.institution.name);
        const haystack = [
          department.name,
          displayName,
          department.shortSummary,
          ...publicDepartmentSearchHospitalTerms(department),
          department.specialty.name
        ]
          .join(" ")
          .toLocaleLowerCase("he");
        return haystack.includes(filters.search!.toLocaleLowerCase("he"));
      })
    : publicDepartments;

  const institutionFilteredDepartments = filters.institutions?.length
    ? searchedDepartments.filter((department) =>
        departmentMatchesPublicInstitutionFilter(department, filters.institutions)
      )
    : searchedDepartments;

  const filteredDepartments = filters.regions?.length
    ? institutionFilteredDepartments.filter((department) =>
        filters.regions?.includes(publicInstitutionRegionForDepartment(department))
      )
    : institutionFilteredDepartments;

  const contributions = await getDepartmentContributions(filteredDepartments.map(department => department.id));
  const contributionsById = new Map(contributions.map(row => [row.departmentId, row]));

  const now = new Date();
  const hasAdvancedRanking = Boolean(
    filters.prioritizeOpenings ||
      filters.prioritizeCommittee ||
      filters.researchPriority ||
      filters.electivePriority ||
      filters.lifestylePriority ||
      filters.teachingPriority ||
      filters.seniorsPriority ||
      filters.clinicalPriority
  );

  const rankedDepartments = filteredDepartments.map((department) => {
    const teachingQuality = average(department.reviews.map((review) => review.teachingQuality));
    const lifestyleBalance = average(department.reviews.map((review) => review.lifestyleBalance));
    const researchExposure = average(department.reviews.map((review) => review.researchExposure));
    const seniorsApproachability = average(
      department.reviews.map((review) => review.seniorsApproachability)
    );
    const averageOverall = average(
      department.reviews.map((review) => review.overallRecommendation)
    );
    const clinicalExposure = averageClinicalExposure(department.reviews);
    const electiveImportance = Math.max(
      ...department.residencyOpenings.map((opening) =>
        Math.max(
          opening.acceptanceCriteria?.departmentElectiveImportance ?? 0,
          opening.acceptanceCriteria?.departmentInternshipImportance ?? 0
        )
      ),
      0
    );
    const hasUpcomingCommittee = department.committees.some(c => c.date.toISOString().slice(0, 10) >= new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)) || department.residencyOpenings.some(
      (opening) => opening.committeeDate && new Date(opening.committeeDate) >= now
    );
    const residentsCount =
      department.residentsCount ??
      importedMetricValue(department.metrics, "מספר_מתמחים", "residentsCount", "activeResidentsCount");
    const shlavAlephPassRate =
      importedMetricValue(department.specialty.metrics, "מעבר_שלב_א", "boardStageAPassRate");
    const shlavBetPassRate =
      importedMetricValue(department.specialty.metrics, "מעבר_שלב_ב", "boardStageBPassRate");
    const newResidentsLatest =
      department.newResidentsThisYear ??
      latestYearlyMetricValue(department.yearlyMetrics, "newResidents", { beforeYear: 2026 });
    const departmentNewResidentsYearly = departmentNewResidentsRowsFromYearlyMetrics(
      department.yearlyMetrics
    );
    const expectedOpeningsCount =
      importedMetricValue(
        department.metrics,
        "צפי תקנים חדשים ב2026",
        "צפי משרות חדשות ב2026",
        "expectedOpenings2026"
      ) ??
      latestYearlyMetricValue(department.yearlyMetrics, "newResidents", { year: 2026 });
    const duns100PhysiciansCount =
      importedMetricValue(department.metrics, "duns100PhysiciansCount") ??
      externalMetricValue(department.externalMetrics, "DUNS100", "duns100PhysiciansCount");
    const seniorPhysiciansCount = importedMetricValue(department.metrics, "מספר_בכירים", "seniorPhysiciansCount");
    const latestResearchMetric = department.researchMetrics[0] ?? null;
    const hasImportedResearch =
      department.metrics.some((metric) => metric.metricKey === "departmentalPublicationsCount" && metric.value) ||
      Boolean(latestResearchMetric?.publicationsCount);

    const rankingScore =
      (filters.prioritizeOpenings && department.residencyOpenings.length > 0 ? 7 : 0) +
      (filters.prioritizeCommittee && hasUpcomingCommittee ? 6 : 0) +
      (filters.researchPriority ?? 0) * researchExposure +
      (filters.electivePriority ?? 0) * electiveImportance +
      (filters.lifestylePriority ?? 0) * lifestyleBalance +
      (filters.teachingPriority ?? 0) * teachingQuality +
      (filters.seniorsPriority ?? 0) * seniorsApproachability +
      (filters.clinicalPriority ?? 0) * clinicalExposure;

    const publicInstitution = publicInstitutionForDepartment(department);
    const countsAsPhysicalDepartment = countsAsPhysicalDepartmentForPublicGroup(department);

    return {
      id: department.id,
      slug: canonicalDepartmentSlugForRecord(department),
      institutionId: publicInstitution.id,
      specialtyId: department.specialty.id,
      medicalArrayId: department.medicalArray?.id ?? null,
      medicalArraySlug: department.medicalArray?.slug ?? null,
      experienceDepartmentIds: [department.id],
      experienceMedicalArrayIds: [] as string[],
      nativeRecommendation: recommendationSummary(department.reviews.map(review => review.overallRecommendation)),
      name: formatDepartmentDisplayName(department.name, department.specialty.name, department.institution.name),
      institutionName: publicInstitution.name,
      institutionSlug: publicInstitution.slug,
      institutionCoverImageUrl: publicInstitution.coverImageUrl,
      institutionType: publicInstitution.type,
      city: publicInstitution.city,
      region: publicInstitution.region,
      specialtyName: department.specialty.name,
      nationalWaitingMedian: isPermanentDepartment(department.id) && importedMetricValue(department.metrics, ...NATIONAL_WAITING_KEYS) === null ? nationalWaitingMedian(department.specialty.metrics) : null,
      coverImageUrl: department.coverImageUrl ?? department.institution.coverImageUrl,
      shortSummary: department.shortSummary,
      reviewCount: department.reviews.length,
      averageOverall,
      teachingQuality,
      lifestyleBalance,
      researchExposure,
      seniorsApproachability,
      clinicalExposure,
      hasOpenResidency: department.residencyOpenings.length > 0,
      hasUpcomingCommittee,
      hasResearch: department.researchOpportunities.length > 0 || hasImportedResearch,
      residentsCount,
      newResidentsLatest,
      departmentNewResidentsYearly,
      seniorPhysiciansCount,
      duns100PhysiciansCount,
      expectedOpeningsCount,
      estimatedPublicationsCount: latestResearchMetric?.publicationsCount ?? null,
      estimatedPublicationsYear: latestResearchMetric?.year ?? null,
      shlavAlephPassRate: department.dataSourceNotes === PERMANENT_MISSING_DETAILS && isPermanentDepartment(department.id) ? null : shlavAlephPassRate,
      shlavBetPassRate: department.dataSourceNotes === PERMANENT_MISSING_DETAILS && isPermanentDepartment(department.id) ? null : shlavBetPassRate,
      dataLastUpdated: department.dataLastUpdated,
      contribution: summarizeContributions(contributionsById.has(department.id) ? [contributionsById.get(department.id)!] : []),
      isFavorite: false,
      favoriteDepartmentId: department.id as string | null,
      countsAsPhysicalDepartment,
      rankingScore
    };
  });

  const groupedByHospitalSpecialty = new Map<string, typeof rankedDepartments>();
  for (const department of rankedDepartments) {
    if (!isRequiredMedicalArraySpecialty(department.specialtyName)) {
      continue;
    }

    const groupKey = `${department.institutionId}:${department.specialtyId}`;
    groupedByHospitalSpecialty.set(groupKey, [
      ...(groupedByHospitalSpecialty.get(groupKey) ?? []),
      department
    ]);
  }

  const emittedArrayGroups = new Set<string>();
  type DirectoryCard = (typeof rankedDepartments)[number] & {
    isArrayCard?: boolean;
    arrayDepartmentCount?: number;
    hrefDepartmentId?: string | null;
    favoriteDepartmentId?: string | null;
  };
  const visibleDirectoryCards: DirectoryCard[] = rankedDepartments.flatMap((department): DirectoryCard[] => {
    const groupKey = `${department.institutionId}:${department.specialtyId}`;
    const group = groupedByHospitalSpecialty.get(groupKey);

    if (!group) {
      return [department];
    }

    if (emittedArrayGroups.has(groupKey)) {
      return [];
    }

    emittedArrayGroups.add(groupKey);

    const first = group.find((item) => item.countsAsPhysicalDepartment) ?? group[0];
    const physicalDepartmentCount =
      group.filter((item) => item.countsAsPhysicalDepartment).length || group.length;
    const totalReviewCount = group.reduce((sum, item) => sum + item.reviewCount, 0);
    const weightedOverall =
      totalReviewCount > 0
        ? group.reduce((sum, item) => sum + item.averageOverall * item.reviewCount, 0) / totalReviewCount
        : average(group.map((item) => item.averageOverall));
    const yearKeys = Array.from(
      new Set(
        group.flatMap((item) =>
          item.departmentNewResidentsYearly?.map((row) => row.year) ?? []
        )
      )
    ).sort((left, right) => right - left);
    const averagedYearlyRows = yearKeys
      .map((year) => {
        const value = duplicateAwareArrayContributionAverage(
          group.map((item) => ({
            value: item.departmentNewResidentsYearly?.find((row) => row.year === year)?.value,
            countsAsPhysicalDepartment: item.countsAsPhysicalDepartment
          })),
          physicalDepartmentCount
        );

        return value === null
          ? null
          : {
              year,
              value,
              rawValue: value.toLocaleString("he-IL")
            };
      })
      .filter((row): row is { year: number; value: number; rawValue: string } => Boolean(row));
    const averageResidents = duplicateAwareArrayContributionAverage(
      group.map((item) => ({
        value: item.residentsCount,
        countsAsPhysicalDepartment: item.countsAsPhysicalDepartment
      })),
      physicalDepartmentCount
    );
    const averageSeniorPhysicians = duplicateAwareArrayContributionAverage(
      group.map((item) => ({
        value: item.seniorPhysiciansCount,
        countsAsPhysicalDepartment: item.countsAsPhysicalDepartment
      })),
      physicalDepartmentCount
    );
    const averageExpectedOpenings = duplicateAwareArrayContributionAverage(
      group.map((item) => ({
        value: item.expectedOpeningsCount,
        countsAsPhysicalDepartment: item.countsAsPhysicalDepartment
      })),
      physicalDepartmentCount
    );
    const departmentCountText = physicalDepartmentCount === 1 ? "מחלקה אחת" : `${physicalDepartmentCount} מחלקות`;
    const arraySpecialtyName = requiredMedicalArraySpecialtyDisplayName(first.specialtyName);

    return [
      {
        ...first,
        id: first.medicalArrayId ? `array-${first.medicalArrayId}` : `array-${groupKey}`,
        slug: first.medicalArraySlug ?? first.slug,
        hrefDepartmentId: first.id,
        favoriteDepartmentId: null as string | null,
        name: `מערך ${arraySpecialtyName}`,
        specialtyName: arraySpecialtyName,
        shortSummary: `מערך ${arraySpecialtyName} הכולל ${departmentCountText} בבית החולים ${first.institutionName}.`,
        reviewCount: totalReviewCount,
        experienceDepartmentIds: group.map((item) => item.id),
        contribution: summarizeContributions(contributions.filter(row => group.some(item => item.id === row.departmentId))),
        experienceMedicalArrayIds: Array.from(new Set(group.flatMap((item) => item.medicalArrayId ? [item.medicalArrayId] : []))),
        nativeRecommendation: combineRecommendations(...group.map(item => item.nativeRecommendation)),
        averageOverall: weightedOverall,
        teachingQuality: average(group.map((item) => item.teachingQuality)),
        lifestyleBalance: average(group.map((item) => item.lifestyleBalance)),
        researchExposure: average(group.map((item) => item.researchExposure)),
        seniorsApproachability: average(group.map((item) => item.seniorsApproachability)),
        clinicalExposure: average(group.map((item) => item.clinicalExposure)),
        hasOpenResidency: group.some((item) => item.hasOpenResidency),
        hasUpcomingCommittee: group.some((item) => item.hasUpcomingCommittee),
        hasResearch: group.some((item) => item.hasResearch),
        residentsCount: averageResidents,
        departmentNewResidentsYearly: averagedYearlyRows,
        seniorPhysiciansCount: averageSeniorPhysicians,
        duns100PhysiciansCount: sumPresentNumber(group.map((item) => item.duns100PhysiciansCount)),
        expectedOpeningsCount: averageExpectedOpenings,
        estimatedPublicationsCount: sumPresentNumber(group.map((item) => item.estimatedPublicationsCount)),
        isFavorite: false,
        rankingScore: Math.max(...group.map((item) => item.rankingScore)),
        isArrayCard: true,
        arrayDepartmentCount: physicalDepartmentCount
      }
    ];
  });

  return visibleDirectoryCards.sort((left, right) => {
    const contributionOrder = compareContributingDepartments(left, right, filters.sort);
    if (contributionOrder) return contributionOrder;
    if (filters.sort === "rating" && right.averageOverall !== left.averageOverall) {
      return right.averageOverall - left.averageOverall;
    }

    if (filters.sort === "reviews" && right.reviewCount !== left.reviewCount) {
      return right.reviewCount - left.reviewCount;
    }

    if (filters.sort === "openings" && Number(right.hasOpenResidency) !== Number(left.hasOpenResidency)) {
      return Number(right.hasOpenResidency) - Number(left.hasOpenResidency);
    }

    if (filters.sort === "research" && Number(right.hasResearch) !== Number(left.hasResearch)) {
      return Number(right.hasResearch) - Number(left.hasResearch);
    }

    if (hasAdvancedRanking && right.rankingScore !== left.rankingScore) {
      return right.rankingScore - left.rankingScore;
    }

    if (right.averageOverall !== left.averageOverall) {
      return right.averageOverall - left.averageOverall;
    }

    const institutionCompare = left.institutionName.localeCompare(right.institutionName, "he");
    if (institutionCompare !== 0) {
      return institutionCompare;
    }

    return left.name.localeCompare(right.name, "he");
  });
}

const getPublicDirectoryDataCached = publicDataCache(
    "getPublicDirectoryData-contributions-20261209-v2-radiology-campuses-20261216",
    getPublicDirectoryData,
    [
      PUBLIC_DATA_CACHE_TAGS.departments,
      PUBLIC_DATA_CACHE_TAGS.directory
    ]
);

async function getFavoriteDepartmentIdSet(userId: string, departmentIds: string[]) {
  const uniqueDepartmentIds = Array.from(new Set(departmentIds.filter(Boolean)));
  if (uniqueDepartmentIds.length === 0) return new Set<string>();

  const favorites = await publicPrisma.favoriteDepartment.findMany({
    where: {
      userId,
      departmentId: {
        in: uniqueDepartmentIds
      }
    },
    select: {
      departmentId: true
    }
  });

  return new Set(favorites.map((favorite) => favorite.departmentId));
}

export async function getDirectoryData(
  filters: Parameters<typeof getPublicDirectoryData>[0],
  userId?: string
) {
  const departments = await getPublicDirectoryDataCached(filters);

  if (!userId) {
    return departments;
  }

  const favoriteDepartmentIds = await getFavoriteDepartmentIdSet(
    userId,
    departments.map((department) => department.favoriteDepartmentId ?? department.hrefDepartmentId ?? department.id)
  );

  return departments.map((department) => ({
    ...department,
    isFavorite: Boolean(
      department.favoriteDepartmentId && favoriteDepartmentIds.has(department.favoriteDepartmentId)
    )
  }));
}

async function getPublicSpecialtyDashboardMetrics(specialtyId: string) {
  if (isNextProductionBuildPhase()) {
    return {
      metrics: [],
      explanationOverrides: [],
      hasConfig: false
    };
  }

  const config = await publicPrisma.specialtyDashboardConfig.findUnique({
      where: {
        specialtyId
      }
    });
  const enabledMetrics = normalizeMetricKeys(
    config?.enabledMetricsJson,
    defaultSpecialtyDashboardMetrics
  );
  const displayOrder = normalizeMetricKeys(
    config?.displayOrderJson,
    enabledMetrics
  );

  const [specialty, departments, dataExplanations, explanationOverrides, demandMetrics] = await Promise.all([
    publicPrisma.specialty.findUnique({
      where: {
        id: specialtyId
      },
      include: {
        metrics: {
          where: {
            metricKey: {
              in: SPECIALTY_DASHBOARD_DEPARTMENT_METRIC_KEYS
            }
          },
          select: {
            metricKey: true,
            label: true,
            value: true,
            rawValue: true,
            unit: true,
            sourceNotes: true,
            lastUpdated: true
          },
          orderBy: {
            metricKey: "asc"
          }
        },
        yearlyMetrics: {
          where: {
            metricKey: "newResidents"
          },
          select: {
            metricKey: true,
            year: true,
            value: true,
            rawValue: true,
            unit: true,
            sourceNotes: true,
            lastUpdated: true
          },
          orderBy: [{ year: "asc" }, { metricKey: "asc" }]
        }
      }
    }),
    publicPrisma.department.findMany({
      where: {
        specialtyId,
        ...publicVisibleDepartmentWhere
      },
      select: {
        id: true,
        residentsCount: true,
        ...permanentDepartmentDataSelect,
        medianResidencyLength: true,
        shlavAlephPassRate: true,
        shlavBetPassRate: true,
        genderBalance: true,
        educationLocationBreakdown: true,
        reviews: {
          select: directoryReviewSelect
        },
        researchOpportunities: {
          where: {
            contentStatus: ContentStatus.PUBLISHED
          },
          select: {
            id: true
          }
        },
        externalMetrics: {
          where: {
            approved: true
          },
          select: {
            metricKey: true,
            value: true,
            sourceName: true,
            approved: true,
            updatedAt: true
          }
        },
        metrics: {
          where: specialtyDashboardMetricWhere,
          select: compactDepartmentMetricSelect
        },
        yearlyMetrics: {
          where: directoryYearlyMetricWhere,
          select: {
            metricKey: true,
            year: true,
            value: true,
            rawValue: true,
            unit: true
          }
        }
      }
    }),
    publicPrisma.dataExplanation.findMany({
      select: dataExplanationSelect
    }),
    getMetricExplanationOverrides({ specialtyId }),
    // Specialty rows, independent of directory filters and department counts.
    publicPrisma.specialtyMetric.findMany({
      where: { metricKey: { in: DEMAND_METRIC_KEYS } },
      select: { specialtyId: true, metricKey: true, value: true, rawValue: true, sourceNotes: true }
    })
  ]);
  const publicDepartments = departments.map(permanentDepartmentDisplay).filter(hasDisplayableResidentCount);
  const metricInput = publicDepartments.map((department) => {
    const importedExternalMetrics = department.metrics
      .filter((metric) => typeof metric.value === "number" && Number.isFinite(metric.value))
      .map((metric) => ({
        metricKey: metric.metricKey === "residentsCount" ? "activeResidentsCount" : metric.metricKey,
        value: metric.value ?? 0,
        sourceName: "MASTER_CSV",
        approved: true
      }));

    return {
      residentsCount:
        department.residentsCount ??
        importedMetricValue(department.metrics, "מספר_מתמחים", "residentsCount", "activeResidentsCount"),
      medianResidencyLength: department.medianResidencyLength,
      shlavAlephPassRate:
        department.shlavAlephPassRate ??
        importedMetricValue(department.metrics, "boardStageAPassRate", "inherited_boardStageAPassRate"),
      shlavBetPassRate:
        department.shlavBetPassRate ??
        importedMetricValue(department.metrics, "boardStageBPassRate", "inherited_boardStageBPassRate"),
      genderBalance: department.genderBalance,
      educationLocationBreakdown: department.educationLocationBreakdown,
      reviewCount: department.reviews.length,
      averageOverall: average(department.reviews.map((review) => review.overallRecommendation)),
      lifestyleBalance: average(department.reviews.map((review) => review.lifestyleBalance)),
      researchExposure: average(department.reviews.map((review) => review.researchExposure)),
      hasResearch:
        department.researchOpportunities.length > 0 ||
        importedMetricValue(department.metrics, "departmentalPublicationsCount") !== null,
      externalMetrics: [...department.externalMetrics, ...importedExternalMetrics],
      yearlyMetrics: department.yearlyMetrics
    };
  });

  return {
    metrics: calculateSpecialtyMetrics(metricInput, enabledMetrics, displayOrder, {
      demandBenchmark: calculateDemandBenchmark(demandMetrics),
      specialtyMetrics: specialty?.metrics ?? [],
      specialtyYearlyMetrics: specialty?.yearlyMetrics ?? [],
      dataExplanations: dataExplanations.map(toMetricDisplayMetadata)
    }),
    explanationOverrides,
    hasConfig: Boolean(config)
  };
}

const getPublicSpecialtyDashboardMetricsCached = publicDataCache(
    "getSpecialtyDashboardMetrics:demand-benchmark-v1-permanent-20261214",
    getPublicSpecialtyDashboardMetrics,
    [
      PUBLIC_DATA_CACHE_TAGS.departments,
      PUBLIC_DATA_CACHE_TAGS.specialtyMetrics,
      PUBLIC_DATA_CACHE_TAGS.metricExplanations
    ]
);

export async function getSpecialtyDashboardMetrics(specialtyId?: string | null) {
  if (!specialtyId) {
    return {
      metrics: [],
      explanationOverrides: [],
      hasConfig: false
    };
  }

  return getPublicSpecialtyDashboardMetricsCached(specialtyId);
}

const getDataExplanationsCached = publicDataCache(
    "getDataExplanations-forecast-display-2027-permanent-20261214",
    async () => {
  if (isNextProductionBuildPhase()) return [];

  const rows = await publicPrisma.dataExplanation.findMany({
    select: dataExplanationSelect,
    orderBy: [{ sheet: "asc" }, { criterion: "asc" }]
  });

  return rows.map(toMetricDisplayMetadata);
    },
    [PUBLIC_DATA_CACHE_TAGS.dataExplanations]
);

export async function getDataExplanations() {
  return getDataExplanationsCached();
}

async function getPublicDepartmentPageData(
  slug: string,
  departmentId?: string | null
) {
  if (isNextProductionBuildPhase()) {
    return null;
  }

  const matchedDepartment = await resolveDepartmentBySlugOrFallback(slug, departmentId);

  if (!matchedDepartment) {
    return null;
  }

  const rawDepartment = await publicPrisma.department.findUnique({
    where: {
      id: matchedDepartment.id
    },
    include: {
      fieldOverrides: permanentDepartmentDataSelect.fieldOverrides,
      institution: true,
      specialty: {
        include: {
          metrics: {
            orderBy: {
              metricKey: "asc"
            }
          },
          yearlyMetrics: {
            orderBy: [{ year: "desc" }, { metricKey: "asc" }]
          }
        }
      },
      heads: {
        orderBy: {
          displayOrder: "asc"
        }
      },
      officialUpdates: {
        where: {
          contentStatus: ContentStatus.PUBLISHED
        },
        orderBy: {
          publishedAt: "desc"
        }
      },
      researchOpportunities: {
        where: {
          contentStatus: ContentStatus.PUBLISHED
        },
        orderBy: {
          publishedAt: "desc"
        }
      },
      residencyOpenings: {
        where: {
          contentStatus: ContentStatus.PUBLISHED
        },
        include: {
          acceptanceCriteria: {
            select: openingCriteriaSelect
          }
        },
        orderBy: [{ isImmediate: "desc" }, { committeeDate: "asc" }, { publishedAt: "desc" }]
      },
      reviews: {
        select: publishedReviewSelect,
        orderBy: {
          publishedAt: "desc"
        }
      },
      representativeAssignments: {
        select: {
          id: true,
          user: {
            select: {
              id: true,
              fullName: true,
              profileImageUrl: true,
              representativeProfile: {
                select: {
                  title: true
                }
              }
            }
          }
        },
        orderBy: {
          createdAt: "asc"
        }
      },
      medicalArray: {
        include: {
          departments: {
            where: publicVisibleDepartmentWhere,
            select: {
              id: true,
              slug: true,
              name: true,
              importStableKey: true,
              residentsCount: true,
              publicContactEmail: true,
              publicContactPhone: true,
              institution: {
                select: compactInstitutionSelect
              },
              specialty: {
                select: compactSpecialtySelect
              },
              metrics: {
                where: comparisonMetricWhere,
                select: compactDepartmentMetricSelect,
                orderBy: {
                  metricKey: "asc"
                }
              },
              yearlyMetrics: {
                where: comparisonYearlyMetricWhere,
                select: {
                  metricKey: true,
                  year: true,
                  value: true,
                  rawValue: true,
                  unit: true,
                  lastUpdated: true
                },
                orderBy: [{ year: "desc" }, { metricKey: "asc" }]
              },
              heads: {
                select: {
                  id: true,
                  name: true,
                  title: true,
                  role: true
                },
                orderBy: {
                  displayOrder: "asc"
                },
                take: 1
              }
            },
            orderBy: {
              name: "asc"
            }
          },
          externalMetrics: {
            where: {
              approved: true
            },
            select: {
              metricKey: true,
              value: true,
              sourceName: true,
              approved: true,
              updatedAt: true
            }
          },
          externalPeople: {
            where: {
              approved: true
            },
            orderBy: [{ rankingYear: "desc" }, { personName: "asc" }],
            select: {
              id: true,
              sourceName: true,
              personName: true,
              roleTitle: true,
              description: true,
              sourceUrl: true,
              rankingYear: true,
              approved: true
            }
          }
        }
      },
      externalMetrics: {
        where: {
          approved: true
        },
        select: {
          metricKey: true,
          value: true,
          sourceName: true,
          approved: true,
          updatedAt: true
        }
      },
      externalPeople: {
        where: {
          approved: true
        },
        orderBy: [{ rankingYear: "desc" }, { personName: "asc" }],
        select: {
          id: true,
          sourceName: true,
          personName: true,
          roleTitle: true,
          description: true,
          sourceUrl: true,
          rankingYear: true,
          approved: true
        }
      },
      metrics: {
        orderBy: {
          metricKey: "asc"
        }
      },
      yearlyMetrics: {
        orderBy: [{ year: "desc" }, { metricKey: "asc" }]
      },
      researchMetrics: {
        where: {
          source: "OpenAlex"
        },
        orderBy: {
          year: "desc"
        },
        take: 5
      }
    }
  });

  const department = rawDepartment ? permanentDepartmentDisplay(rawDepartment) : null;
  if (!department || !hasDisplayableResidentCount(department)) {
    return null;
  }

  const isRequiredArrayProfile = isRequiredMedicalArraySpecialty(department.specialty.name);
  const effectiveHospitalName = effectiveHospitalNameForPublicDepartment(department);
  const effectiveInstitutionRecord =
    effectiveHospitalName !== department.institution.name
      ? await publicPrisma.institution.findFirst({
          where: {
            name: effectiveHospitalName
          }
        })
      : null;
  const effectiveInstitution = {
    ...department.institution,
    ...(effectiveInstitutionRecord ?? {}),
    name: effectiveHospitalName,
    region: resolveInstitutionRegion({
      ...(effectiveInstitutionRecord ?? department.institution),
      name: effectiveHospitalName
    })
  };
  const effectiveInstitutionId = effectiveInstitutionRecord?.id ?? department.institutionId;
  const [sameSpecialtyDepartmentsRaw, forcedArrayDepartmentsRaw, fallbackMedicalArray] = await Promise.all([
    publicPrisma.department.findMany({
      where: {
        specialtyId: department.specialtyId,
        ...publicVisibleDepartmentWhere
      },
      select: {
        id: true,
        name: true,
        importStableKey: true,
        residentsCount: true,
        metrics: {
          where: publicOptionMetricWhere,
          select: {
            metricKey: true,
            label: true,
            rawValue: true,
            value: true
          }
        },
        institution: true,
        specialty: {
          select: {
            name: true
          }
        }
      }
    }),
    isRequiredArrayProfile
      ? publicPrisma.department.findMany({
          where: {
            specialtyId: department.specialtyId,
            ...publicVisibleDepartmentWhere
          },
          select: {
            id: true,
            slug: true,
            name: true,
            importStableKey: true,
            residentsCount: true,
            publicContactEmail: true,
            publicContactPhone: true,
            institution: {
              select: compactInstitutionSelect
            },
            specialty: {
              select: compactSpecialtySelect
            },
            metrics: {
              where: comparisonMetricWhere,
              select: compactDepartmentMetricSelect,
              orderBy: {
                metricKey: "asc"
              }
            },
            yearlyMetrics: {
              where: comparisonYearlyMetricWhere,
              select: {
                metricKey: true,
                year: true,
                value: true,
                rawValue: true,
                unit: true,
                lastUpdated: true
              },
              orderBy: [{ year: "desc" }, { metricKey: "asc" }]
            },
            heads: {
              select: {
                id: true,
                name: true,
                title: true,
                role: true
              },
              orderBy: {
                displayOrder: "asc"
              },
              take: 1
            }
          },
          orderBy: {
            name: "asc"
          }
        })
      : Promise.resolve(null),
    isRequiredArrayProfile && !department.medicalArray
      ? publicPrisma.medicalArray.findUnique({
          where: {
            hospitalId_specialtyId: {
              hospitalId: effectiveInstitutionId,
              specialtyId: department.specialtyId
            }
          },
          include: {
            externalMetrics: {
              where: {
                approved: true
              },
              select: {
                metricKey: true,
                value: true,
                sourceName: true,
                approved: true,
                updatedAt: true
              }
            },
            externalPeople: {
              where: {
                approved: true
              },
              orderBy: [{ rankingYear: "desc" }, { personName: "asc" }],
              select: {
                id: true,
                sourceName: true,
                personName: true,
                roleTitle: true,
                description: true,
                sourceUrl: true,
                rankingYear: true,
                approved: true
              }
            }
          }
        })
      : Promise.resolve(null)
  ]);
  const sameSpecialtyPublicDepartments = sameSpecialtyDepartmentsRaw.filter(hasDisplayableResidentCount);
  const forcedArrayDepartmentsVisible = forcedArrayDepartmentsRaw?.filter(hasDisplayableResidentCount) ?? null;
  const medicalArrayDepartmentsVisible =
    department.medicalArray?.departments?.filter(hasDisplayableResidentCount) ?? [];
  const effectiveSiblingDepartmentIds = new Set(
    sameSpecialtyPublicDepartments
      .filter((item) => effectiveHospitalNameForPublicDepartment(item) === effectiveHospitalName)
      .map((item) => item.id)
  );
  const physicalSiblingDepartmentIds = new Set(
    sameSpecialtyPublicDepartments
      .filter(
        (item) =>
          effectiveHospitalNameForPublicDepartment(item) === effectiveHospitalName &&
          countsAsPhysicalDepartmentForPublicGroup(item)
      )
      .map((item) => item.id)
  );
  const forcedArrayDepartments =
    forcedArrayDepartmentsVisible
      ?.filter((item) => effectiveSiblingDepartmentIds.has(item.id))
      .map((item) => ({
        ...item,
        countsAsPhysicalDepartment: countsAsPhysicalDepartmentForPublicGroup(item)
      })) ?? null;
  const profileMedicalArray = isRequiredArrayProfile
    ? {
        id: department.medicalArray?.id ?? fallbackMedicalArray?.id ?? `virtual-${effectiveInstitutionId}-${department.specialtyId}`,
        hospitalId: effectiveInstitutionId,
        specialtyId: department.specialtyId,
        name: department.medicalArray?.name ?? fallbackMedicalArray?.name ?? `מערך ${department.specialty.name} · ${effectiveInstitution.name}`,
        slug: department.medicalArray?.slug ?? fallbackMedicalArray?.slug ?? `array-${effectiveInstitution.slug}-${department.specialty.slug}`,
        description:
          department.medicalArray?.description ??
          fallbackMedicalArray?.description ??
          `מערך ${department.specialty.name} בבית החולים ${effectiveInstitution.name}`,
        recruitedResidentsByYear: department.medicalArray?.recruitedResidentsByYear ?? fallbackMedicalArray?.recruitedResidentsByYear ?? null,
        totalPublicationsCount: department.medicalArray?.totalPublicationsCount ?? fallbackMedicalArray?.totalPublicationsCount ?? null,
        residentPublicationsCount: department.medicalArray?.residentPublicationsCount ?? fallbackMedicalArray?.residentPublicationsCount ?? null,
        publicationYears: department.medicalArray?.publicationYears ?? fallbackMedicalArray?.publicationYears ?? null,
        publicationSourceUrl: department.medicalArray?.publicationSourceUrl ?? fallbackMedicalArray?.publicationSourceUrl ?? null,
        specialistsCount: department.medicalArray?.specialistsCount ?? fallbackMedicalArray?.specialistsCount ?? null,
        createdAt: department.medicalArray?.createdAt ?? fallbackMedicalArray?.createdAt ?? department.createdAt,
        updatedAt: department.medicalArray?.updatedAt ?? fallbackMedicalArray?.updatedAt ?? department.updatedAt,
        departments:
          forcedArrayDepartments && forcedArrayDepartments.length > 0
            ? forcedArrayDepartments
            : medicalArrayDepartmentsVisible,
        externalMetrics: department.medicalArray?.externalMetrics ?? fallbackMedicalArray?.externalMetrics ?? [],
        externalPeople: department.medicalArray?.externalPeople ?? fallbackMedicalArray?.externalPeople ?? []
      }
    : department.medicalArray;

  const siblingDepartmentCount = physicalSiblingDepartmentIds.size || effectiveSiblingDepartmentIds.size;

  return {
    ...department,
    institution: effectiveInstitution,
    specialty: {
      ...department.specialty,
      groupAsArray: isRequiredArrayProfile || department.specialty.groupAsArray
    },
    medicalArray: profileMedicalArray,
    name: formatDepartmentDisplayName(department.name, department.specialty.name, department.institution.name),
    slug: canonicalDepartmentSlugForRecord(department),
    siblingDepartmentCount,
    isFavorite: false,
    summary: {
      reviewCount: department.reviews.length,
      teachingQuality: average(department.reviews.map((review) => review.teachingQuality)),
      workAtmosphere: average(department.reviews.map((review) => review.workAtmosphere)),
      seniorsApproachability: average(
        department.reviews.map((review) => review.seniorsApproachability)
      ),
      researchExposure: average(department.reviews.map((review) => review.researchExposure)),
      lifestyleBalance: average(department.reviews.map((review) => review.lifestyleBalance)),
      clinicalExposure: averageClinicalExposure(department.reviews),
      overallRecommendation: average(
        department.reviews.map((review) => review.overallRecommendation)
      )
    }
  };
}

const getPublicDepartmentPageDataCached = publicDataCache(
    "getPublicDepartmentPageData-security-20261022-lev-hasharon-v1-radiology-campuses-20261216",
    getPublicDepartmentPageData,
    [
      PUBLIC_DATA_CACHE_TAGS.departments,
      PUBLIC_DATA_CACHE_TAGS.departmentDetails
    ]
);

export async function getDepartmentPageData(
  slug: string,
  viewerId?: string,
  departmentId?: string | null
) {
  const department = await getPublicDepartmentPageDataCached(slug, departmentId ?? null);

  if (!department || !viewerId) {
    return department;
  }

  const favorite = await publicPrisma.favoriteDepartment.findUnique({
    where: {
      userId_departmentId: {
        userId: viewerId,
        departmentId: department.id
      }
    },
    select: {
      departmentId: true
    }
  });

  return {
    ...department,
    isFavorite: Boolean(favorite)
  };
}

export async function getPublicExperienceReviews(departmentIds: string[]) {
  return publicPrisma.review.findMany({
    where: { departmentId: { in: departmentIds }, department: { is: publicVisibleDepartmentWhere } },
    select: publishedReviewSelect,
    orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }]
  });
}

type ComparisonMetricInput = {
  metricKey: string;
  value: number | null;
  rawValue?: string | null;
  unit?: string | null;
};

type ComparisonYearlyMetricInput = ComparisonMetricInput & {
  year: number;
};

type ComparisonDepartmentInput = {
  id: string;
  slug: string;
  name: string;
  medianResidencyLength?: string | null;
  metrics: ComparisonMetricInput[];
  yearlyMetrics: ComparisonYearlyMetricInput[];
  institution: {
    name: string;
    slug: string;
    coverImageUrl?: string | null;
  };
  specialty: {
    id: string;
    name: string;
    slug: string;
    groupAsArray: boolean;
  };
  medicalArray?: {
    departments?: ComparisonDepartmentInput[] | null;
  } | null;
};

const COMPARISON_MISSING_VALUE = missingImportedDataText;

function isInvalidComparisonRawValue(value: string | null | undefined) {
  return isSpreadsheetErrorValue(value);
}

function formatComparisonNumber(value: number) {
  return new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(value);
}

function comparisonMetricDisplay(metric: ComparisonMetricInput | ComparisonYearlyMetricInput | null | undefined) {
  if (!metric || isInvalidComparisonRawValue(metric.rawValue)) return null;

  if (metric.rawValue?.trim()) {
    return metric.rawValue.trim();
  }

  if (typeof metric.value !== "number" || !Number.isFinite(metric.value)) {
    return null;
  }

  const formatted = formatComparisonNumber(metric.value);
  if (metric.unit === "%") return `${formatted}%`;
  if (metric.unit === "months") return `${formatted} חודשים`;
  if (metric.unit === "years") return `${formatted} שנים`;
  if (metric.unit && metric.unit !== "count") return `${formatted} ${metric.unit}`;

  return formatted;
}

function durationYearsFromComparisonText(value: string | number | null | undefined, unit?: string | null) {
  if (value === null || value === undefined) return null;

  const text = String(value).trim();
  const values = (text.match(/\d+(?:[.,]\d+)?/g) ?? [])
    .map((item) => Number(item.replace(",", ".")))
    .filter((item) => Number.isFinite(item));
  if (values.length === 0) return null;

  const shouldConvertFromMonths =
    unit === "months" || /חודש/.test(text) || values.some((item) => item > 12 && item <= 180);
  const years = values.map((item) => (shouldConvertFromMonths ? item / 12 : item));

  return years.reduce((sum, item) => sum + item, 0) / years.length;
}

function durationYearsFromComparisonMetric(metric: ComparisonMetricInput | null | undefined) {
  if (!metric || isInvalidComparisonRawValue(metric.rawValue)) return null;

  return durationYearsFromComparisonText(
    metric.rawValue ?? (typeof metric.value === "number" ? metric.value : null),
    metric.unit
  );
}

function formatComparisonYears(value: number | null) {
  return typeof value === "number" && Number.isFinite(value)
    ? `${formatComparisonNumber(value)} שנים`
    : COMPARISON_MISSING_VALUE;
}

function comparisonImportedMetric(
  metrics: ComparisonMetricInput[],
  ...metricKeys: string[]
) {
  const [fieldOrKey, ...aliases] = metricKeys;
  if (!fieldOrKey) return null;

  return resolveImportedMetric(metrics, fieldOrKey, { aliases });
}

function comparisonYearlyMetric(
  metrics: ComparisonYearlyMetricInput[],
  metricKey: string,
  options: { year?: number } = {}
) {
  return metrics
    .filter((metric) => metric.metricKey === metricKey)
    .filter((metric) => (options.year ? metric.year === options.year : true))
    .sort((left, right) => right.year - left.year)[0] ?? null;
}

function comparisonArrayDepartments(department: ComparisonDepartmentInput | null) {
  if (!department) return [];

  return department.specialty.groupAsArray && department.medicalArray?.departments?.length
    ? department.medicalArray.departments
    : [department];
}

function comparisonArrayAverageValue(values: Array<number | null | undefined>, denominator: number) {
  return duplicateAwareArrayMetricAverage(values, denominator);
}

function comparisonMetricNumber(metric: ComparisonMetricInput | ComparisonYearlyMetricInput | null) {
  return typeof metric?.value === "number" && Number.isFinite(metric.value) ? metric.value : null;
}

function comparisonExpectedOpeningsValue(department: ComparisonDepartmentInput) {
  const sourceDepartments = comparisonArrayDepartments(department);
  const isArray = sourceDepartments.length > 1 && department.specialty.groupAsArray;

  if (isArray) {
    const rangeDisplay = duplicateAwareArrayMetricRangeDisplay(
      sourceDepartments.map((item) =>
        parseMetricRange(
          comparisonImportedMetric(item.metrics, "צפי תקנים חדשים ב2026", "expectedOpenings2026")?.rawValue
        )
      ),
      sourceDepartments.length
    );

    if (rangeDisplay) {
      return rangeDisplay;
    }

    const averaged = comparisonArrayAverageValue(
      sourceDepartments.map((item) => {
        const metric =
          comparisonImportedMetric(item.metrics, "צפי תקנים חדשים ב2026", "expectedOpenings2026") ??
          comparisonYearlyMetric(item.yearlyMetrics, "newResidents", { year: 2026 });

        return comparisonMetricNumber(metric);
      }),
      sourceDepartments.length
    );

    return averaged === null ? COMPARISON_MISSING_VALUE : formatComparisonNumber(averaged);
  }

  const directMetric =
    comparisonImportedMetric(department.metrics, "צפי תקנים חדשים ב2026", "expectedOpenings2026") ??
    comparisonYearlyMetric(department.yearlyMetrics, "newResidents", { year: 2026 });

  return comparisonMetricDisplay(directMetric) ?? COMPARISON_MISSING_VALUE;
}

function comparisonMedianWaitingValue(department: ComparisonDepartmentInput, national: string | null = null) {
  const metric = comparisonImportedMetric(department.metrics, "זמן_המתנה_חציוני_לתקן", "medianWaitingTime");
  return comparisonMetricDisplay(metric) ?? (isPermanentDepartment(department.id) ? national : null) ?? COMPARISON_MISSING_VALUE;
}

function comparisonActualDurationValue(department: ComparisonDepartmentInput) {
  const metric = comparisonImportedMetric(
    department.metrics,
    "משך_ממוצע_בפועל",
    "actualAverageDuration",
    "medianResidencyDurationMonths"
  );
  const years =
    durationYearsFromComparisonMetric(metric) ??
    durationYearsFromComparisonText(department.medianResidencyLength);

  return formatComparisonYears(years);
}

async function getPublicDepartmentComparisonData(input: {
  departmentIds: string[];
  specialtyId?: string | null;
}) {
  if (isNextProductionBuildPhase()) {
    return {
      status: "empty" as const,
      rows: [],
      specialtyName: null
    };
  }

  const departmentIds = Array.from(new Set(input.departmentIds.filter(Boolean))).slice(0, 4);

  if (departmentIds.length === 0) {
    return {
      status: "empty" as const,
      rows: [],
      specialtyName: null
    };
  }

  const departmentsRaw = await publicPrisma.department.findMany({
    where: {
      ...publicVisibleDepartmentWhere,
      id: {
        in: departmentIds
      }
    },
    select: {
      id: true,
      ...permanentDepartmentDataSelect,
      slug: true,
      name: true,
      medianResidencyLength: true,
      institution: {
        select: {
          name: true,
          slug: true,
          coverImageUrl: true
        }
      },
      specialty: {
        select: compactSpecialtySelect
      },
      metrics: {
        where: comparisonMetricWhere,
        select: {
          metricKey: true,
          value: true,
          rawValue: true,
          unit: true
        }
      },
      yearlyMetrics: {
        where: comparisonYearlyMetricWhere,
        select: {
          metricKey: true,
          year: true,
          value: true,
          rawValue: true,
          unit: true
        }
      },
      medicalArray: {
        select: {
          departments: {
            where: publicVisibleDepartmentWhere,
            select: {
              id: true,
              slug: true,
              name: true,
              medianResidencyLength: true,
              institution: {
                select: {
                  name: true,
                  slug: true,
                  coverImageUrl: true
                }
              },
              specialty: {
                select: compactSpecialtySelect
              },
              metrics: {
                where: comparisonMetricWhere,
                select: {
                  metricKey: true,
                  value: true,
                  rawValue: true,
                  unit: true
                }
              },
              yearlyMetrics: {
                where: comparisonYearlyMetricWhere,
                select: {
                  metricKey: true,
                  year: true,
                  value: true,
                  rawValue: true,
                  unit: true
                }
              }
            },
            orderBy: {
              name: "asc"
            }
          }
        }
      }
    }
  });

  const normalizeComparisonDepartment = (department: (typeof departmentsRaw)[number]): ComparisonDepartmentInput => ({
    ...permanentDepartmentDisplay(department),
    specialty: {
      ...department.specialty,
      groupAsArray: isRequiredMedicalArraySpecialty(department.specialty.name) || department.specialty.groupAsArray
    },
    medicalArray: department.medicalArray
      ? {
          departments: department.medicalArray.departments.map((arrayDepartment) => ({
            ...arrayDepartment,
            specialty: {
              ...arrayDepartment.specialty,
              groupAsArray:
                isRequiredMedicalArraySpecialty(arrayDepartment.specialty.name) ||
                arrayDepartment.specialty.groupAsArray
            },
            medicalArray: null
          }))
        }
      : null
  });

  const baseById = new Map(
    departmentsRaw.map((department) => [department.id, normalizeComparisonDepartment(department)])
  );
  const orderedBaseDepartments = departmentIds
    .map((id) => baseById.get(id))
    .filter((department): department is ComparisonDepartmentInput => Boolean(department));
  const departments = orderedBaseDepartments;

  const specialtyIds = Array.from(new Set(departments.map((department) => department.specialty.id)));
  const nationalWaiting = departments.some(d => isPermanentDepartment(d.id))
    ? await publicPrisma.specialtyMetric.findMany({ where: { specialtyId: { in: specialtyIds }, metricKey: { in: NATIONAL_WAITING_KEYS } }, select: { specialtyId: true, metricKey: true, value: true, rawValue: true } }) : [];

  if (
    specialtyIds.length > 1 ||
    (input.specialtyId && specialtyIds.some((specialtyId) => specialtyId !== input.specialtyId))
  ) {
    return {
      status: "mixed-specialty" as const,
      rows: [],
      specialtyName: null
    };
  }

  return {
    status: "ok" as const,
    specialtyName: departments[0]?.specialty.name ?? null,
    rows: departments.map((department) => {
      const isArray = Boolean(department.specialty.groupAsArray && department.medicalArray);
      const arrayDepartments = department.medicalArray?.departments ?? [];
      const physicalArrayDepartmentCount = arrayDepartments.filter(
        (arrayDepartment) =>
          !("countsAsPhysicalDepartment" in arrayDepartment) ||
          arrayDepartment.countsAsPhysicalDepartment !== false
      ).length;
      const arrayDepartmentCount = isArray
        ? physicalArrayDepartmentCount || arrayDepartments.length
        : 0;
      const specialtyName = requiredMedicalArraySpecialtyDisplayName(department.specialty.name);
      const name = isArray
        ? `מערך ${specialtyName}`
        : formatDepartmentDisplayName(department.name, department.specialty.name, department.institution.name);

      return {
        id: department.id,
        name,
        hospitalName: department.institution.name,
        hospitalSlug: department.institution.slug,
        hospitalCoverImageUrl: department.institution.coverImageUrl,
        specialtyId: department.specialty.id,
        specialtyName,
        isArray,
        arrayDepartmentCount,
        actualDuration: comparisonActualDurationValue(department),
        expectedOpenings2026: comparisonExpectedOpeningsValue(department),
        medianWaitingTime: comparisonMedianWaitingValue(department, nationalWaitingMedian(nationalWaiting.filter(row => row.specialtyId === department.specialty.id)))
      };
    })
  };
}

const getDepartmentComparisonDataCached = publicDataCache(
    "getDepartmentComparisonData-lev-hasharon-v1-radiology-campuses-20261216",
    getPublicDepartmentComparisonData,
    [
      PUBLIC_DATA_CACHE_TAGS.departments,
      PUBLIC_DATA_CACHE_TAGS.directory
    ]
);

export async function getDepartmentComparisonData(input: Parameters<typeof getPublicDepartmentComparisonData>[0]) {
  return getDepartmentComparisonDataCached(input);
}

export async function getActiveSalaryAssumption() {
  return publicPrisma.salaryAssumption.findFirst({
    where: {
      active: true
    },
    orderBy: {
      updatedAt: "desc"
    }
  });
}

export async function getOpeningPageData(openingId: string) {
  const opening = await publicPrisma.residencyOpening.findFirst({
    where: {
      id: openingId,
      contentStatus: ContentStatus.PUBLISHED,
      department: {
        is: publicVisibleDepartmentWhere
      }
    },
    include: {
      department: {
        include: {
          institution: true,
          specialty: true,
          heads: {
            orderBy: {
              displayOrder: "asc"
            }
          }
        }
      },
      acceptanceCriteria: {
        select: openingCriteriaSelect
      },
      _count: {
        select: {
          applications: true
        }
      }
    }
  });

  if (!opening) {
    return null;
  }

  return {
    ...opening,
    department: {
      ...opening.department,
      slug: canonicalDepartmentSlugForRecord(opening.department)
    }
  };
}

export async function getOpeningApplicationPageData(openingId: string) {
  const opening = await publicPrisma.residencyOpening.findFirst({
    where: {
      id: openingId,
      contentStatus: ContentStatus.PUBLISHED,
      status: {
        in: [OpportunityStatus.OPEN, OpportunityStatus.UPCOMING]
      },
      OR: [{ applicationDeadline: null }, { applicationDeadline: { gte: new Date() } }],
      department: {
        is: publicVisibleDepartmentWhere
      }
    },
    include: {
      department: {
        include: {
          institution: true,
          specialty: true
        }
      },
      acceptanceCriteria: {
        select: openingCriteriaSelect
      }
    }
  });

  if (!opening) {
    return null;
  }

  return {
    ...opening,
    department: {
      ...opening.department,
      slug: canonicalDepartmentSlugForRecord(opening.department)
    }
  };
}

export async function getInstitutionOptions() {
  const departments = await getDepartmentOptions();
  const institutions = new Map<string, { id: string; name: string; type: "HOSPITAL" | "HMO" }>();

  for (const department of departments) {
    if (!institutions.has(department.institution.id)) {
      institutions.set(department.institution.id, {
        id: department.institution.id,
        name: department.institution.name,
        type: department.institution.type
      });
    }
  }

  return Array.from(institutions.values()).sort((left, right) =>
    left.name.localeCompare(right.name, "he")
  );
}

export async function getUserDashboardData(userId: string) {
  const user = await publicPrisma.user.findUnique({
    where: {
      id: userId
    },
    include: {
      auditEntries: { where: { action: "auth.registration" }, select: { metadata: true }, orderBy: { createdAt: "desc" }, take: 1 },
      favorites: {
        where: {
          department: {
            is: publicVisibleDepartmentWhere
          }
        },
        include: {
          department: {
            include: {
              institution: true,
              specialty: true
            }
          }
        }
      },
      representativeAssignments: {
        include: {
          department: {
            include: {
              institution: true,
              specialty: true
            }
          }
        },
        orderBy: {
          createdAt: "desc"
        }
      },
      representativeProfile: true
    }
  });

  if (!user) {
    return null;
  }

  return {
    ...user,
    favorites: user.favorites.map((favorite) => ({
      ...favorite,
      department: {
        ...favorite.department,
        slug: canonicalDepartmentSlugForRecord(favorite.department)
      }
    })),
    representativeAssignments: user.representativeAssignments.map((assignment) => ({
      ...assignment,
      department: {
        ...assignment.department,
        slug: canonicalDepartmentSlugForRecord(assignment.department)
      }
    }))
  };
}

export async function getFavoritesData(userId: string) {
  const favorites = await publicPrisma.favoriteDepartment.findMany({
    where: {
      userId,
      department: {
        is: publicVisibleDepartmentWhere
      }
    },
    include: {
      department: {
        include: {
          institution: true,
          specialty: true,
          reviews: {
            select: {
              overallRecommendation: true
            }
          },
          residencyOpenings: {
            where: {
              contentStatus: ContentStatus.PUBLISHED,
              status: {
                in: [OpportunityStatus.OPEN, OpportunityStatus.UPCOMING]
              }
            }
          },
          researchOpportunities: {
            where: {
              contentStatus: ContentStatus.PUBLISHED
            }
          }
        }
      }
    }
  });

  return favorites.map((favorite) => ({
    id: favorite.department.id,
    slug: canonicalDepartmentSlugForRecord(favorite.department),
    name: formatDepartmentDisplayName(favorite.department.name, favorite.department.specialty.name, favorite.department.institution.name),
    institutionName: favorite.department.institution.name,
    city: favorite.department.institution.city,
    specialtyName: favorite.department.specialty.name,
    coverImageUrl:
      favorite.department.coverImageUrl ?? favorite.department.institution.coverImageUrl,
    shortSummary: favorite.department.shortSummary,
    reviewCount: favorite.department.reviews.length,
    averageOverall: average(
      favorite.department.reviews.map((review) => review.overallRecommendation)
    ),
    hasOpenResidency: favorite.department.residencyOpenings.length > 0,
    hasResearch: favorite.department.researchOpportunities.length > 0,
    isFavorite: true
  }));
}

export async function getRepresentativeDashboardData(
  userId: string
) {
  const departments = await getManagedDepartments(userId);
  const managedDepartmentIds = departments.map((department) => department.id);

  if (managedDepartmentIds.length === 0) {
    return [];
  }

  const departmentsWithContent = await prisma.department.findMany({
    where: {
      id: {
        in: managedDepartmentIds
      }
    },
    include: {
      institution: true,
      specialty: true,
      heads: {
        orderBy: {
          displayOrder: "asc"
        }
      },
      representativeAssignments: {
        include: {
          user: {
            include: {
              representativeProfile: true
            }
          }
        }
      },
      departmentChangeRequests: {
        where: {
          submittedByUserId: userId
        },
        orderBy: {
          createdAt: "desc"
        },
        take: 3
      },
      officialUpdates: {
        orderBy: {
          createdAt: "desc"
        }
      },
      researchOpportunities: {
        orderBy: {
          createdAt: "desc"
        }
      },
      residencyOpenings: {
        where: {
          supersedesOpeningId: null
        },
        include: {
          acceptanceCriteria: {
            select: openingCriteriaSelect
          },
          pendingRevisions: {
            where: {
              contentStatus: ContentStatus.PENDING_REVIEW
            },
            select: {
              id: true,
              createdAt: true,
              reviewedAt: true
            },
            orderBy: {
              createdAt: "desc"
            },
            take: 1
          },
          createdBy: {
            select: {
              id: true,
              fullName: true
            }
          },
          applications: {
            select: {
              id: true,
              matchScore: true,
              isTopMatch: true
            }
          },
          _count: {
            select: {
              applications: true
            }
          }
        },
        orderBy: [{ contentStatus: "asc" }, { status: "asc" }, { committeeDate: "asc" }, { createdAt: "desc" }]
      }
    },
    orderBy: [{ institution: { name: "asc" } }, { name: "asc" }]
  });

  return departmentsWithContent.map((department) => ({
    ...department,
    slug: canonicalDepartmentSlugForRecord(department)
  }));
}

export async function getRepresentativeOpeningFormData(
  userId: string,
  openingId?: string
) {
  const managedDepartments = await getManagedDepartments(userId);
  const managedDepartmentIds = managedDepartments.map((department) => department.id);

  const departmentOptions = await prisma.department.findMany({
    where:
      managedDepartmentIds.length > 0
        ? {
            id: {
              in: managedDepartmentIds
            }
          }
        : {
            id: "__none__"
          },
    select: {
      id: true,
      name: true,
      institution: {
        select: {
          name: true
        }
      },
      specialty: {
        select: {
          name: true
        }
      }
    },
    orderBy: [{ institution: { name: "asc" } }, { name: "asc" }]
  });

  if (!openingId) {
    return {
      departmentOptions,
      opening: null
    };
  }

  const opening = await prisma.residencyOpening.findUnique({
    where: {
      id: openingId
    },
    include: {
      createdBy: {
        select: {
          id: true,
          fullName: true,
          email: true
        }
      },
      department: {
        include: {
          institution: true,
          specialty: true
        }
      },
      acceptanceCriteria: true,
      supersedesOpening: {
        select: {
          id: true,
          title: true,
          departmentId: true
        }
      },
      attachments: {
        orderBy: {
          createdAt: "desc"
        }
      }
    }
  });

  if (!opening || !managedDepartmentIds.includes(opening.departmentId)) {
    return {
      departmentOptions,
      opening: null
    };
  }

  return {
    departmentOptions,
    opening
  };
}

export async function getOpeningManagementData(
  userId: string,
  openingId: string
) {
  const managedDepartments = await getManagedDepartments(userId);
  const managedDepartmentIds = new Set(managedDepartments.map((department) => department.id));

  const opening = await prisma.residencyOpening.findUnique({
    where: {
      id: openingId
    },
    include: {
      department: {
        include: {
          institution: true,
          specialty: true
        }
      },
      acceptanceCriteria: true,
      supersedesOpening: {
        select: {
          id: true,
          title: true,
          departmentId: true,
          status: true
        }
      },
      attachments: {
        orderBy: {
          createdAt: "desc"
        }
      }
    }
  });

  if (!opening || !managedDepartmentIds.has(opening.departmentId)) {
    return null;
  }

  const applicationSourceOpeningId = opening.supersedesOpeningId ?? opening.id;
  const applications = await prisma.openingApplication.findMany({
    where: {
      openingId: applicationSourceOpeningId
    },
    include: {
      files: {
        orderBy: {
          createdAt: "desc"
        }
      }
    }
  });

  applications.sort((left, right) => {
    if (left.isTopMatch !== right.isTopMatch) {
      return left.isTopMatch ? -1 : 1;
    }

    const leftScore = left.matchScore ?? -1;
    const rightScore = right.matchScore ?? -1;

    if (leftScore !== rightScore) {
      return rightScore - leftScore;
    }

    return right.createdAt.getTime() - left.createdAt.getTime();
  });

  return {
    ...opening,
    applications
  };
}

export async function getAdminDashboardData() {
  const [
    stats,
    publicDirectory,
    pendingUserVerifications,
    pendingReviewSubmissions,
    pendingDepartmentChangeRequests,
    pendingOpeningApprovals,
    recentOpeningApplications,
    users,
    representativeUsers,
    departments,
    institutions,
    specialties,
    pendingMistakeReports,
    pendingRepresentativeRequests,
    pendingScrapeRevisions,
    specialtyDashboardConfigs,
    dunsImportBatches,
    dataImportJobs,
    masterImportRowLogs,
    researchMetrics,
    openAlexMappingStatus,
    openAlexRunLogs,
    duns100RunLogs,
    crawlerCoverage,
    auditLogs
  ] = await Promise.all([
    prisma.$transaction([
      prisma.user.count(),
      prisma.reviewSubmission.count({
        where: {
          status: SubmissionStatus.PENDING_REVIEW
        }
      }),
      prisma.residencyOpening.count({
        where: {
          contentStatus: ContentStatus.PENDING_REVIEW
        }
      }),
      prisma.departmentChangeRequest.count({
        where: {
          status: SubmissionStatus.PENDING_REVIEW
        }
      }),
      prisma.openingApplication.count({
        where: {
          status: {
            in: [OpeningApplicationStatus.SUBMITTED, OpeningApplicationStatus.UNDER_REVIEW]
          }
        }
      }),
      prisma.departmentMistakeReport.count({
        where: {
          status: "OPEN"
        }
      }),
      prisma.departmentRepresentativeRequest.count({
        where: {
          status: "PENDING"
        }
      }),
      prisma.departmentScrapeRevision.count({
        where: {
          status: "PENDING_REVIEW"
        }
      }),
      prisma.user.count({
        where: {
          verificationStatus: VerificationStatus.PENDING_ADMIN_REVIEW
        }
      })
    ]),
    getPublicDirectoryDataCached({ searchAcrossSpecialties: true }),
    prisma.user.findMany({
      where: {
        verificationStatus: VerificationStatus.PENDING_ADMIN_REVIEW
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        roleStatus: true,
        auditEntries: { where: { action: "auth.registration" }, select: { metadata: true }, orderBy: { createdAt: "desc" }, take: 1 },
        emailVerified: true,
        verificationStatus: true,
        verificationSubmittedAt: true,
        uploadedFiles: {
          where: {
            category: UploadedFileCategory.USER_VERIFICATION_PROOF
          },
          orderBy: {
            createdAt: "desc"
          },
          take: 1
        }
      },
      orderBy: {
        verificationSubmittedAt: "asc"
      }
    }),
    prisma.reviewSubmission.findMany({
      where: {
        status: SubmissionStatus.PENDING_REVIEW
      },
      include: {
        department: {
          include: {
            institution: true
          }
        },
        verificationFiles: {
          orderBy: {
            createdAt: "desc"
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 10
    }),
    prisma.departmentChangeRequest.findMany({
      where: {
        status: SubmissionStatus.PENDING_REVIEW
      },
      include: {
        department: {
          include: {
            institution: true
          }
        },
        submittedBy: true
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 10
    }),
    prisma.residencyOpening.findMany({
      where: {
        contentStatus: ContentStatus.PENDING_REVIEW
      },
      include: {
        department: {
          include: {
            institution: true,
            specialty: true
          }
        },
        createdBy: true,
        acceptanceCriteria: true,
        attachments: {
          orderBy: {
            createdAt: "desc"
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 10
    }),
    prisma.openingApplication.findMany({
      include: {
        files: {
          orderBy: {
            createdAt: "desc"
          }
        },
        opening: {
          include: {
            department: {
              include: {
                institution: true
              }
            }
          }
        }
      },
      orderBy: [{ isTopMatch: "desc" }, { matchScore: "desc" }, { createdAt: "desc" }],
      take: 10
    }),
    prisma.user.findMany({
      select: {
        id: true,
        fullName: true,
        email: true,
        roleKey: true,
        isApprovedPublisher: true,
        createdAt: true
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 12
    }),
    prisma.user.findMany({
      where: {
        roleKey: RoleKey.REPRESENTATIVE
      },
      include: {
        representativeProfile: true,
        representativeAssignments: {
          include: {
            department: {
              include: {
                institution: true
              }
            }
          },
          orderBy: {
            createdAt: "asc"
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 12
    }),
    prisma.department.findMany({
      include: {
        institution: true,
        specialty: true,
        heads: {
          orderBy: {
            displayOrder: "asc"
          }
        },
        officialUpdates: {
          orderBy: {
            createdAt: "desc"
          }
        },
        researchOpportunities: {
          orderBy: {
            createdAt: "desc"
          }
        }
      },
      orderBy: [{ institution: { name: "asc" } }, { name: "asc" }]
    }),
    prisma.institution.findMany({
      orderBy: {
        name: "asc"
      }
    }),
    prisma.specialty.findMany({
      orderBy: {
        name: "asc"
      }
    }),
    prisma.departmentMistakeReport.findMany({
      where: {
        status: "OPEN"
      },
      include: {
        department: {
          include: {
            institution: true
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      }
    }),
    prisma.departmentRepresentativeRequest.findMany({
      where: {
        status: "PENDING"
      },
      include: {
        department: {
          include: {
            institution: true
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 8
    }),
    prisma.departmentScrapeRevision.findMany({
      where: {
        status: "PENDING_REVIEW"
      },
      include: {
        department: {
          include: {
            institution: true
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 8
    }),
    prisma.specialtyDashboardConfig.findMany(),
    prisma.dataImportBatch.findMany({
      include: {
        records: {
          take: 12,
          orderBy: {
            physicianName: "asc"
          }
        }
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 8
    }),
    prisma.dataImportJob.findMany({
      include: {
        batch: {
          include: {
            records: {
              take: 4,
              orderBy: {
                physicianName: "asc"
              }
            }
          }
        }
      },
      orderBy: {
        updatedAt: "desc"
      },
      take: 8
    }),
    prisma.dataImportRowLog.findMany({
      orderBy: {
        createdAt: "desc"
      },
      take: 24
    }),
    prisma.departmentResearchMetric.findMany({
      where: {
        department: {
          importStableKey: {
            not: null
          }
        }
      },
      include: {
        department: {
          include: {
            institution: true,
            specialty: true
          }
        }
      },
      orderBy: {
        lastUpdated: "desc"
      },
      take: 16
    }),
    getOpenAlexMappingStatus(prisma, 16),
    prisma.auditLog.findMany({
      where: {
        action: {
          startsWith: "openalex."
        }
      },
      include: {
        actor: true
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 12
    }),
    prisma.auditLog.findMany({
      where: {
        action: {
          startsWith: "duns100."
        }
      },
      include: {
        actor: true
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 12
    }),
    (async () => {
      const importedWhere = {
        importStableKey: {
          not: null
        }
      } as const;
      const [totalImportedDepartments, dunsCovered, openAlexCovered] = await Promise.all([
        prisma.department.count({
          where: importedWhere
        }),
        prisma.departmentExternalMetric.count({
          where: {
            metricKey: "duns100PhysiciansCount",
            sourceName: "DUNS100",
            approved: true,
            department: {
              is: importedWhere
            }
          }
        }),
        prisma.departmentResearchMetric.findMany({
          where: {
            source: "OpenAlex",
            needsMapping: false,
            publicationsCount: {
              not: null
            },
            department: importedWhere
          },
          distinct: ["departmentId"],
          select: {
            departmentId: true
          }
        })
      ]);

      return {
        totalImportedDepartments,
        duns100Covered: dunsCovered,
        openAlexCovered: openAlexCovered.length
      };
    })(),
    prisma.auditLog.findMany({
      include: {
        actor: true
      },
      orderBy: {
        createdAt: "desc"
      },
      take: 14
    })
  ]);

  return {
    stats: {
      users: stats[0],
      departments: publicDirectory.length,
      pendingReviewSubmissions: stats[1],
      pendingOpeningApprovals: stats[2],
      pendingDepartmentChangeRequests: stats[3],
      pendingOpeningApplications: stats[4],
      pendingMistakeReports: stats[5],
      pendingRepresentativeRequests: stats[6],
      pendingScrapeRevisions: stats[7],
      pendingUserVerifications: stats[8]
    },
    pendingUserVerifications,
    pendingReviewSubmissions,
    pendingDepartmentChangeRequests,
    pendingOpeningApprovals,
    recentOpeningApplications,
    users,
    representativeUsers,
    departments,
    institutions,
    specialties,
    pendingMistakeReports,
    pendingRepresentativeRequests,
    pendingScrapeRevisions,
    specialtyDashboardConfigs,
    dunsImportBatches,
    dataImportJobs,
    masterImportRowLogs,
    researchMetrics,
    openAlexMappingStatus,
    openAlexRunLogs,
    duns100RunLogs,
    crawlerCoverage,
    auditLogs
  };
}

export async function getReviewFormContext(departmentSlug?: string) {
  const departments = await getDepartmentOptions();

  return {
    departments,
    selectedDepartment: departmentSlug
      ? departments.find((department) => department.slug === departmentSlug) ?? null
      : null
  };
}

export async function getDepartmentEditorPageData(departmentId: string) {
  return prisma.department.findUnique({
    where: {
      id: departmentId
    },
    include: {
      metrics: { where: { metricKey: { in: ["professorsAmongSeniors", "departmentBoardPassA", "departmentBoardPassB"] } } },
      institution: true,
      specialty: true,
      heads: {
        orderBy: {
          displayOrder: "asc"
        }
      },
      officialUpdates: {
        orderBy: {
          createdAt: "desc"
        }
      },
      researchOpportunities: {
        orderBy: {
          createdAt: "desc"
        }
      }
    }
  });
}

export async function getPublisherRequestFormContext() {
  const [departments, institutions] = await Promise.all([
    getDepartmentOptions(),
    getInstitutionOptions()
  ]);

  return { departments, institutions };
}

export async function canUserPublishDepartment(userId: string, departmentId: string) {
  const user = await prisma.user.findUnique({
    where: {
      id: userId
    }
  });

  if (!user) {
    return false;
  }

  if (user.roleKey !== RoleKey.REPRESENTATIVE) {
    return false;
  }

  const assignment = await prisma.representativeAssignment.findFirst({
    where: {
      userId,
      departmentId
    }
  });

  return Boolean(assignment);
}

export { userRoleLabel, reviewerTypeLabel, openingTypeLabel, openingApplicationStatusLabel } from "@/lib/query-labels";
