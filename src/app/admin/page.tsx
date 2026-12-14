import { ADMIN_NOTIFICATION_EMAIL } from '@/lib/admin-notification';
import { after } from 'next/server';
import { dispatchAdminNotifications } from '@/lib/server/admin-notifications';
import { prisma } from '@/lib/prisma';
import { NotificationStatus } from '@/components/admin/notification-status';
import { residentConditionRows } from "@/lib/resident-conditions";
import { signupWorkplaceLabel } from "@/lib/signup-workplace";
import { SourceVisibilityControls } from "@/components/admin/source-visibility-controls";
import { getSourceVisibility } from "@/lib/server/source-visibility";
import { getCareerFitVisibility } from "@/server/site-features/visibility";
import { CareerFitVisibilityControl } from "@/components/admin/career-fit-visibility-control";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Prisma } from "@prisma/client";
import { requireAdmin } from "@/lib/auth-guards";
import {
  getAdminDashboardData,
  openingApplicationStatusLabel,
  reviewerTypeLabel,
  userRoleLabel
} from "@/lib/queries";
import { DepartmentChangeReviewForm } from "@/components/admin/department-change-review-form";
import { AdminDepartmentDirectory } from "@/components/admin/admin-department-directory";
import { DataRefreshPanels } from "@/components/admin/data-refresh-panels";
import { DepartmentManagementForm } from "@/components/admin/department-management-form";
import { DunsImportPanel } from "@/components/admin/duns-import-panel";
import { InstitutionManagementForm } from "@/components/admin/hospital-management-form";
import { OpeningApplicationModerationForm } from "@/components/admin/opening-application-moderation-form";
import { OpeningReviewForm } from "@/components/admin/opening-review-form";
import { RepresentativeAssignmentForm } from "@/components/admin/representative-assignment-form";
import { RepresentativeCreationForm } from "@/components/admin/representative-creation-form";
import { RepresentativeRequestReviewForm } from "@/components/admin/representative-request-review-form";
import { ReviewModerationForm } from "@/components/admin/review-moderation-form";
import { SpecialtyDashboardConfigForm } from "@/components/admin/specialty-dashboard-config-form";
import { SpecialtyManagementForm } from "@/components/admin/specialty-management-form";
import { ShebaEntFellowshipPanel } from "@/components/admin/sheba-ent-fellowship-panel";
import { UserRoleForm } from "@/components/admin/user-role-form";
import { UserVerificationReviewForm } from "@/components/admin/user-verification-review-form";
import { StatCard } from "@/components/dashboard/stat-card";
import { PageShell } from "@/components/layout/page-shell";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import { MAINLY_TAUGHT_BY_OPTIONS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

function openingStatusLabel(status: "OPEN" | "UPCOMING" | "CLOSED") {
  if (status === "OPEN") {
    return { label: "פתוח להגשה", tone: "success" as const };
  }

  if (status === "UPCOMING") {
    return { label: "עתידי", tone: "warning" as const };
  }

  return { label: "סגור", tone: "default" as const };
}

function readJsonRecord(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Record<string, Prisma.JsonValue>;
}

function readJsonString(value: Prisma.JsonValue | undefined) {
  return typeof value === "string" ? value : null;
}

function readJsonNumber(value: Prisma.JsonValue | undefined) {
  return typeof value === "number" ? value : null;
}

function mainlyTaughtByLabel(value: Prisma.JsonValue | undefined) {
  const typedValue = typeof value === "string" ? value : null;
  return MAINLY_TAUGHT_BY_OPTIONS.find((option) => option.value === typedValue)?.label ?? null;
}

function roleDetailsRows(value: Prisma.JsonValue | null | undefined, reviewerType: string) {
  const details = readJsonRecord(value);

  if (!details) {
    return [];
  }

  const rows: Array<[string, string | number | null]> = [
    ["פקולטה לרפואה", readJsonString(details.medicalSchool)],
    ["דירוג כללי", readJsonNumber(details.overallRating)],
    ["עידוד למחקר", readJsonNumber(details.researchEncouragement)],
    ["מי הוביל את הלמידה", mainlyTaughtByLabel(details.mainlyTaughtBy)],
    ["חשיפה קלינית", readJsonNumber(details.clinicalExposure)]
  ];

  if (reviewerType === "STUDENT") {
    rows.push(["אורך הסבב / האלקטיב", readJsonString(details.rotationLength)]);
    rows.push(["שנת ההתרחשות", readJsonString(details.yearOfExperience)]);
  }

  if (reviewerType === "INTERN") {
    rows.push(["משך במחלקה (שבועות)", readJsonNumber(details.durationWeeks)]);
    rows.push(["שנת ההתרחשות", readJsonString(details.yearOfExperience)]);
  }

  if (reviewerType !== "STUDENT") {
    rows.push(["יחס מהמתמחים", readJsonNumber(details.attitudeFromResidents)]);
    rows.push(["יחס מהבכירים", readJsonNumber(details.attitudeFromSeniors)]);
    rows.push(["עומס ואיזון חיים", readJsonNumber(details.workloadBalance)]);
  }

  if (reviewerType === "RESIDENT") rows.push(...residentConditionRows(value));
  return rows.filter((row) => row[1] !== null && row[1] !== undefined && row[1] !== "");
}

function roleFitText(value: Prisma.JsonValue | null | undefined) {
  const details = readJsonRecord(value);
  return readJsonString(details?.fitForWho);
}

function textOrFallback(value: string, fallback: string) {
  return value.trim() ? value : fallback;
}

function professionalRoleStatusLabel(value: string | null) {
  switch (value) {
    case "medical_student":
      return "סטודנט/ית לרפואה";
    case "intern":
      return "סטאז'ר/ית";
    case "post_intern":
      return "רופא/ה אחרי סטאז׳ ולפני התמחות";
    case "resident":
      return "מתמחה";
    case "specialist":
      return "רופא בכיר / מומחה";
    case "other":
      return "אחר";
    default:
      return "לא צוין";
  }
}

function AdminAccordionSection({
  title,
  description,
  actionCount = 0,
  open = false,
  children
}: {
  title: string;
  description?: string;
  actionCount?: number;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group rounded-[1.35rem] border border-brand-100 bg-white/95 shadow-sm">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-black text-ink">{title}</h2>
            {actionCount > 0 ? <Badge tone="warning">{actionCount} דורש טיפול</Badge> : null}
          </div>
          {description ? <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p> : null}
        </div>
        <span className="rounded-full border border-brand-100 bg-brand-50 px-3 py-1 text-xs font-black text-brand-900 group-open:hidden">
          פתיחה
        </span>
        <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-black text-slate-600 group-open:inline-flex">
          סגירה
        </span>
      </summary>
      <div className="border-t border-brand-100/70 px-4 py-5 md:px-5">{children}</div>
    </details>
  );
}

function QueueEmpty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-slate-50 px-4 py-4 text-sm text-slate-600">{children}</p>;
}

export const maxDuration = 60;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ review?: string }> }) {
  await requireAdmin();
  const [data, notificationCount, search] = await Promise.all([getAdminDashboardData(), prisma.adminNotification.count({ where: { status: { in: ['PENDING', 'FAILED', 'SENDING'] } } }), searchParams]);
  if (notificationCount) after(async () => {
    try { await dispatchAdminNotifications(); }
    catch { console.error('admin_notification_retry_deferred'); }
  });
  const pendingContentActions =
    data.stats.pendingReviewSubmissions +
    data.stats.pendingOpeningApprovals +
    data.stats.pendingDepartmentChangeRequests +
    data.stats.pendingRepresentativeRequests +
    data.stats.pendingScrapeRevisions;
  const hasVerificationAction = data.pendingUserVerifications.length > 0;
  const hasMistakeAction = data.pendingMistakeReports.length > 0;

  const sourceVisibility = await getSourceVisibility();
  const careerFit = await getCareerFitVisibility();
  return (
    <PageShell className="space-y-6 py-8">
      <NotificationStatus pending={notificationCount} recipient={ADMIN_NOTIFICATION_EMAIL} />
      <CareerFitVisibilityControl initial={careerFit} />
      <SourceVisibilityControls initial={sourceVisibility} />
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/survey-reviews" className="inline-flex min-h-12 items-center justify-center gap-3 rounded-lg bg-brand-700 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"><span>ניהול תגובות סקר הסטאז׳</span><span aria-hidden="true">←</span></Link>
        <Link href="/admin/usage" className="inline-flex min-h-12 items-center rounded-lg border border-brand-200 px-5 py-3 text-sm font-bold">נתוני שימוש ופעולות משתמשים</Link>
        <Link href="/admin/department-corrections" className="inline-flex min-h-12 items-center rounded-lg border border-brand-200 px-5 py-3 text-sm font-bold">תיקוני מחלקות ועדכוני קבצים</Link>
        <a href="/admin/users" className="inline-flex min-h-12 items-center rounded-lg bg-brand-800 px-5 py-3 text-sm font-bold text-white">חיפוש משתמשים וניהול הרשאות</a>
        <Link href="/admin/placements" className="inline-flex min-h-11 items-center px-3 text-sm text-brand-800 underline underline-offset-4">בקרת פיילוט סבבים ואלקטיבים</Link>
      </div>
      <SectionHeading
        eyebrow="דשבורד אדמין"
        title="אישורים, נתונים ופיקוח"
        description="העמוד מסודר לפי דחיפות: קודם אימותים ודיווחי טעות, אחר כך כלים ותורים נוספים."
      />

      <Card id="user-verifications" className={`rounded-[1.35rem] ${hasVerificationAction ? "border-amber-200 bg-amber-50/60" : ""}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-black text-ink">אימות סטטוס מקצועי</h2>
              {hasVerificationAction ? (
                <Badge tone="warning">{data.pendingUserVerifications.length} ממתינים לפעולה</Badge>
              ) : (
                <Badge tone="success">אין פעולה נדרשת</Badge>
              )}
            </div>
            <p className="mt-2 text-sm leading-7 text-slate-700">
              כל בקשות האימות שממתינות לאדמין. אישור כאן פותח גישה מלאה לפי מודל ההרשאות הנוכחי.
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 xl:grid-cols-2">
          {data.pendingUserVerifications.length === 0 ? (
            <QueueEmpty>אין כרגע משתמשים שממתינים לאימות.</QueueEmpty>
          ) : (
            data.pendingUserVerifications.map((user) => (
              <div key={user.id} className="rounded-2xl border border-amber-200 bg-white p-4 text-sm leading-7 text-slate-700">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-ink">{user.fullName}</p>
                    <p>{user.email}{user.phone ? ` · ${user.phone}` : ""}</p>
                    <p className="text-xs font-semibold text-slate-500">
                      {professionalRoleStatusLabel(user.roleStatus)}
                {signupWorkplaceLabel(user.auditEntries[0]?.metadata) ? ` · ${signupWorkplaceLabel(user.auditEntries[0]?.metadata)}` : ""}
                      {user.verificationSubmittedAt ? ` · ${formatDate(user.verificationSubmittedAt)}` : ""}
                    </p>
                  </div>
                  <Badge tone={user.emailVerified ? "success" : "warning"}>
                    {user.emailVerified ? "מייל אומת" : "ממתין למייל"}
                  </Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  {user.uploadedFiles.map((file) => (
                    <Link
                      key={file.id}
                      href={`/api/files/${file.id}`}
                      className="rounded-full border border-brand-200 bg-white px-3 py-2 font-semibold text-brand-800"
                    >
                      מסמך אימות: {file.originalName}
                    </Link>
                  ))}
                </div>
                <UserVerificationReviewForm userId={user.id} />
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className={`rounded-[1.35rem] ${hasMistakeAction ? "border-red-200 bg-red-50/50" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-black text-ink">דיווחי טעות פתוחים</h2>
              {hasMistakeAction ? <Badge tone="warning">{data.pendingMistakeReports.length} פתוחים</Badge> : <Badge tone="success">נקי</Badge>}
            </div>
            <p className="mt-2 text-sm leading-7 text-slate-700">
              דיווחים מהציבור על מידע חסר או שגוי במחלקות.
            </p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 xl:grid-cols-2">
          {data.pendingMistakeReports.length === 0 ? (
            <QueueEmpty>אין כרגע דיווחי טעות פתוחים.</QueueEmpty>
          ) : (
            data.pendingMistakeReports.map((report) => (
              <div key={report.id} className="rounded-2xl border border-red-100 bg-white p-4 text-sm leading-7 text-slate-700">
                <p className="font-bold text-ink">{report.department.institution.name} · {report.department.name}</p>
                <p>{report.explanation}</p>
                <p className="text-xs font-semibold text-slate-500">{report.reporterName} · {report.reporterEmail}</p>
              </div>
            ))
          )}
        </div>
      </Card>

      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="משתמשים" value={data.stats.users} />
        <StatCard
          label="מחלקות ומערכים באתר"
          value={data.stats.departments}
          helper="כל מחלקה או מערך נספרים פעם אחת, לפי התצוגה במאגר."
        />
        <StatCard label="חוויות ממתינות" value={data.stats.pendingReviewSubmissions} />
        <StatCard label="משרות לאישור" value={data.stats.pendingOpeningApprovals} />
        <StatCard label="שינויי מחלקה" value={data.stats.pendingDepartmentChangeRequests} />
        <StatCard label="מועמדויות פעילות" value={data.stats.pendingOpeningApplications} />
        <StatCard label="דיווחי טעות" value={data.stats.pendingMistakeReports} />
        <StatCard label="בקשות נציגות" value={data.stats.pendingRepresentativeRequests} />
        <StatCard label="דראפטים מסריקה" value={data.stats.pendingScrapeRevisions} />
        <StatCard label="אימותי משתמשים" value={data.stats.pendingUserVerifications} />
      </div>

      <AdminAccordionSection
        title="תורים שממתינים לאישור"
        open={Boolean(search.review)}
        description="חוויות, משרות, שינויי מחלקה, בקשות נציגות ודראפטים מסריקת אתרים."
        actionCount={pendingContentActions}
      >
        <div className="grid gap-5 xl:grid-cols-2">
          <section>
            <h3 className="text-base font-black text-ink">חוויות ממתינות לאישור</h3>
            <div className="mt-4 space-y-5">
              {data.pendingReviewSubmissions.length === 0 ? (
                <QueueEmpty>אין כרגע חוויות שממתינות לטיפול.</QueueEmpty>
              ) : (
                data.pendingReviewSubmissions.map((submission) => (
                  <div key={submission.id} className="rounded-2xl bg-brand-50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-ink">
                          {submission.department.institution.name} · {submission.department.name}
                        </p>
                        <p className="text-sm text-slate-600">
                          {reviewerTypeLabel(submission.reviewerType)}
                          {submission.phone ? ` · ${submission.phone}` : ""}
                          {submission.email ? ` · ${submission.email}` : ""}
                        </p>
                      </div>
                      <Badge tone="warning">ממתין</Badge>
                    </div>
                    <p className="mt-3 text-sm leading-7 text-slate-600">
                      <span className="font-semibold text-ink">מה עבד טוב: </span>
                      {textOrFallback(submission.pros, "לא נכתב טקסט חופשי בשדה הזה.")}
                    </p>
                    <p className="mt-2 text-sm leading-7 text-slate-600">
                      <span className="font-semibold text-ink">מה פחות עבד: </span>
                      {textOrFallback(submission.cons, "לא נכתב טקסט חופשי בשדה הזה.")}
                    </p>
                    <p className="mt-2 text-sm leading-7 text-slate-600">
                      <span className="font-semibold text-ink">טיפ למי שמגיע/ה: </span>
                      {textOrFallback(submission.tips, "לא הושאר טיפ נוסף.")}
                    </p>
                    {roleDetailsRows(submission.roleDetails, submission.reviewerType).length > 0 ? (
                      <div className="mt-4 grid gap-3 md:grid-cols-2">
                        {roleDetailsRows(submission.roleDetails, submission.reviewerType).map(([label, value]) => (
                          <div key={label} className="rounded-2xl border border-brand-100 bg-white px-4 py-3 text-sm">
                            <p className="text-xs font-semibold text-slate-500">{label}</p>
                            <p className="mt-1 font-semibold text-ink">{String(value)}</p>
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {roleFitText(submission.roleDetails) ? (
                      <p className="mt-3 rounded-2xl border border-brand-100 bg-white px-4 py-3 text-sm leading-7 text-slate-700">
                        <span className="font-semibold text-ink">למי המחלקה מתאימה: </span>
                        {roleFitText(submission.roleDetails)}
                      </p>
                    ) : null}
                    <div className="mt-4 flex flex-wrap gap-3 text-xs">
                      {submission.phone ? (
                        <span className="rounded-full border border-brand-100 bg-white px-3 py-2 font-semibold text-brand-900">
                          אימות טלפוני זמין
                        </span>
                      ) : null}
                      {submission.verificationFiles.map((file) => (
                        <Link key={file.id} href={`/api/files/${file.id}`} className="rounded-full border border-brand-200 px-3 py-2 font-semibold text-brand-800">
                          מסמך הוכחה: {file.originalName}
                        </Link>
                      ))}
                    </div>
                    <div id={`review-${submission.id}`}><ReviewModerationForm reviewId={submission.id} /></div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section>
            <h3 className="text-base font-black text-ink">משרות פתוחות שממתינות לאישור</h3>
            <div className="mt-4 space-y-5">
              {data.pendingOpeningApprovals.length === 0 ? (
                <QueueEmpty>אין כרגע משרות פתוחות שממתינות לאישור.</QueueEmpty>
              ) : (
                data.pendingOpeningApprovals.map((opening) => {
                  const status = openingStatusLabel(opening.status);
                  return (
                    <div key={opening.id} className="rounded-2xl bg-brand-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-ink">{opening.title}</p>
                          <p className="text-sm text-slate-600">
                            {opening.department.institution.name} · {opening.department.name}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Badge tone="warning">ממתין</Badge>
                          <Badge tone={status.tone}>{status.label}</Badge>
                        </div>
                      </div>
                      <p className="mt-3 text-sm leading-7 text-slate-700">{opening.summary}</p>
                      <div className="mt-4 grid gap-3 md:grid-cols-2">
                        <div className="rounded-2xl border border-brand-100 bg-white px-4 py-3 text-sm">
                          <p className="text-xs font-semibold text-slate-500">מועד ועדה</p>
                          <p className="mt-1 font-semibold text-ink">{formatDate(opening.committeeDate)}</p>
                        </div>
                        <div className="rounded-2xl border border-brand-100 bg-white px-4 py-3 text-sm">
                          <p className="text-xs font-semibold text-slate-500">נוצר על ידי</p>
                          <p className="mt-1 font-semibold text-ink">
                            {opening.createdBy?.fullName ?? "נציג/ה לא זמין/ה"}
                          </p>
                        </div>
                      </div>
                      <OpeningReviewForm openingId={opening.id} />
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section>
            <h3 className="text-base font-black text-ink">שינויי מחלקה שממתינים לאישור</h3>
            <div className="mt-4 space-y-5">
              {data.pendingDepartmentChangeRequests.length === 0 ? (
                <QueueEmpty>אין כרגע שינויי מחלקה שממתינים לטיפול.</QueueEmpty>
              ) : (
                data.pendingDepartmentChangeRequests.map((request) => (
                  <div key={request.id} className="rounded-2xl bg-brand-50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-ink">
                          {request.department.institution.name} · {request.department.name}
                        </p>
                        <p className="text-sm text-slate-600">נשלח על ידי {request.submittedBy.fullName}</p>
                      </div>
                      <Badge tone="warning">ממתין</Badge>
                    </div>
                    <p className="mt-3 text-sm leading-7 text-slate-700">{request.summary ?? "עדכון עמוד מחלקה"}</p>
                    <DepartmentChangeReviewForm requestId={request.id} />
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="space-y-5">
            <div>
              <h3 className="text-base font-black text-ink">בקשות נציגות מחלקה</h3>
              <div className="mt-4 space-y-3">
                {data.pendingRepresentativeRequests.length === 0 ? (
                  <QueueEmpty>אין כרגע בקשות נציגות ממתינות.</QueueEmpty>
                ) : (
                  data.pendingRepresentativeRequests.map((request) => (
                    <div key={request.id} className="rounded-2xl bg-brand-50 p-4 text-sm leading-7 text-slate-700">
                      <p className="font-bold text-ink">{request.department.institution.name} · {request.department.name}</p>
                      <p>{request.requesterName} · {request.requesterEmail} · {request.requesterPhone}</p>
                      <Badge tone="warning">ממתין לאישור</Badge>
                      <RepresentativeRequestReviewForm requestId={request.id} />
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <h3 className="text-base font-black text-ink">דראפטים מסריקת אתרים</h3>
              <div className="mt-4 space-y-3">
                {data.pendingScrapeRevisions.length === 0 ? (
                  <QueueEmpty>אין כרגע דראפטים מסריקה.</QueueEmpty>
                ) : (
                  data.pendingScrapeRevisions.map((revision) => (
                    <div key={revision.id} className="rounded-2xl bg-brand-50 p-4 text-sm leading-7 text-slate-700">
                      <p className="font-bold text-ink">{revision.department.institution.name} · {revision.department.name}</p>
                      <p className="truncate text-xs text-slate-500">{revision.sourceUrl}</p>
                      <p className="text-xs font-semibold text-slate-500">{formatDate(revision.createdAt)}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      </AdminAccordionSection>

      <AdminAccordionSection
        title="ייבוא וריענון נתונים"
        description="CSV, ריענון אתרי מחלקות, DUNS100 ו-OpenAlex. הסורקים אינם רצים בטעינת עמודים ציבוריים."
      >
        <div className="space-y-5">
          <DataRefreshPanels
            rowLogs={data.masterImportRowLogs.map((log) => ({
              id: log.id,
              sourceFile: log.sourceFile,
              target: log.target,
              rowNumber: log.rowNumber,
              status: log.status,
              warningsJson: log.warningsJson,
              errorsJson: log.errorsJson
            }))}
            mappingRows={data.openAlexMappingStatus}
            researchMetrics={data.researchMetrics.map((metric) => ({
              id: metric.id,
              year: metric.year,
              publicationsCount: metric.publicationsCount,
              confidenceScore: metric.confidenceScore,
              needsMapping: metric.needsMapping,
              isAmbiguous: metric.isAmbiguous,
              department: {
                name: metric.department.name,
                institution: {
                  name: metric.department.institution.name
                },
                specialty: {
                  name: metric.department.specialty.name
                }
              }
            }))}
            openAlexRunLogs={data.openAlexRunLogs.map((log) => ({
              id: log.id,
              action: log.action,
              createdAt: log.createdAt,
              metadata: log.metadata,
              actor: log.actor ? { fullName: log.actor.fullName } : null
            }))}
            duns100RunLogs={data.duns100RunLogs.map((log) => ({
              id: log.id,
              action: log.action,
              createdAt: log.createdAt,
              metadata: log.metadata,
              actor: log.actor ? { fullName: log.actor.fullName } : null
            }))}
            crawlerCoverage={data.crawlerCoverage}
          />

          <DunsImportPanel
            jobs={data.dataImportJobs.map((job) => ({
              id: job.id,
              rootUrl: job.rootUrl,
              status: job.status,
              maxPages: job.maxPages,
              yearsDepth: job.yearsDepth,
              progressJson: job.progressJson,
              errorMessage: job.errorMessage,
              batchId: job.batchId
            }))}
            institutions={data.institutions.map((institution) => ({
              id: institution.id,
              name: institution.name
            }))}
            specialties={data.specialties.map((specialty) => ({
              id: specialty.id,
              name: specialty.name
            }))}
            departments={data.departments.map((department) => ({
              id: department.id,
              name: `${department.institution.name} · ${department.specialty.name} · ${department.name}`,
              institutionId: department.institutionId,
              specialtyId: department.specialtyId
            }))}
            batches={data.dunsImportBatches.map((batch) => ({
              id: batch.id,
              sourceUrl: batch.sourceUrl,
              sourceType: batch.sourceType,
              target: batch.target,
              extractionInstruction: batch.extractionInstruction,
              status: batch.status,
              parsedJson: batch.parsedJson,
              createdAt: batch.createdAt,
              records: batch.records.map((record) => ({
                id: record.id,
                physicianName: record.physicianName,
                roleTitle: record.roleTitle,
                hospitalNameRaw: record.hospitalNameRaw,
                specialtyRaw: record.specialtyRaw,
                sourceSnippet: record.sourceSnippet,
                sourceLabel: record.sourceLabel,
                confidenceScore: record.confidenceScore,
                normalizedHospitalId: record.normalizedHospitalId,
                normalizedSpecialtyId: record.normalizedSpecialtyId,
                normalizedDepartmentId: record.normalizedDepartmentId
              }))
            }))}
          />

          <ShebaEntFellowshipPanel />
        </div>
      </AdminAccordionSection>

      <AdminAccordionSection title="ניהול מחלקות, מוסדות ותחומים">
        <div className="grid gap-6 xl:grid-cols-2">
          <Card className="xl:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-ink">ייבוא קבצי MASTER</h2>
                <p className="mt-2 text-sm leading-7 text-slate-600">
                  העלאה מבוקרת של MASTER_Spec.csv ו-MASTER_Dept.csv עם תצוגה מקדימה, בדיקת כותרות וספירת שינויים.
                </p>
              </div>
              <Link
                href="/admin/master-csv"
                className="rounded-full bg-brand-700 px-5 py-3 text-sm font-black text-white"
              >
                ניהול ייבוא CSV
              </Link>
            </div>
          </Card>

          <Card className="xl:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-ink">בדיקת רופאים מהקרולר</h2>
                <p className="mt-2 text-sm leading-7 text-slate-600">
                  סקירה לפי בית חולים של רופאים וקישורי מחלקה לפני כל ייבוא או פרסום ציבורי.
                </p>
              </div>
              <Link
                href="/admin/crawler-review"
                className="rounded-full bg-brand-700 px-5 py-3 text-sm font-black text-white"
              >
                Crawler Review
              </Link>
            </div>
          </Card>

          <Card>
            <div className="flex h-full flex-col justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-ink">ניהול אלקטיבים</h2>
                <p className="mt-2 text-sm leading-7 text-slate-600">
                  חשבונות מחלקה, הגדרות זמינות וחלונות תאריכים. אדמין בלבד.
                </p>
              </div>
              <Link href="/admin/electives" className="inline-flex w-fit rounded-full bg-brand-700 px-5 py-3 text-sm font-black text-white">
                פתיחה
              </Link>
            </div>
          </Card>

          <Card>
            <div className="flex h-full flex-col justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-ink">סבבים קליניים</h2>
                <p className="mt-2 text-sm leading-7 text-slate-600">
                  מודול נפרד לסטודנטים מחו״ל, בתי חולים, תשלומים וכללי משרד הבריאות. אדמין בלבד.
                </p>
              </div>
              <Link href="/admin/clinical-rotations" className="inline-flex w-fit rounded-full bg-brand-700 px-5 py-3 text-sm font-black text-white">
                פתיחה
              </Link>
            </div>
          </Card>

          <Card>
            <div className="flex h-full flex-col justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-ink">מידע פלושיפים</h2>
                <p className="mt-2 text-sm leading-7 text-slate-600">
                  תחומים, תוכניות וניסיון ישראלי לפלושיפים עתידיים. אדמין בלבד.
                </p>
              </div>
              <Link href="/admin/fellowships" className="inline-flex w-fit rounded-full bg-brand-700 px-5 py-3 text-sm font-black text-white">
                פתיחה
              </Link>
            </div>
          </Card>

          <Card className="xl:col-span-2">
            <h2 className="text-xl font-bold text-ink">ניהול דשבורד תחום התמחות</h2>
            <p className="mt-2 text-sm leading-7 text-slate-600">
              לכל תחום אפשר לבחור אילו מדדים יוצגו למשתמשים ובאיזה סדר.
            </p>
            <div className="mt-5">
              <SpecialtyDashboardConfigForm
                specialties={data.specialties.map((specialty) => ({
                  id: specialty.id,
                  name: specialty.name
                }))}
                configs={data.specialtyDashboardConfigs.map((config) => ({
                  specialtyId: config.specialtyId,
                  enabledMetricsJson: config.enabledMetricsJson,
                  displayOrderJson: config.displayOrderJson
                }))}
              />
            </div>
          </Card>

          <Card>
            <h2 className="text-xl font-bold text-ink">מחלקות פעילות</h2>
            <p className="mt-2 text-sm text-slate-600">
              יצירת מחלקה חדשה עדיין נעשית מכאן; שינויים ציבוריים מנציג/ה עוברים אישור.
            </p>
            <div className="mt-4">
              <DepartmentManagementForm
                institutions={data.institutions.map((institution) => ({
                  id: institution.id,
                  name: institution.name,
                  type: institution.type
                }))}
                specialties={data.specialties.map((specialty) => ({
                  id: specialty.id,
                  name: specialty.name
                }))}
              />
            </div>
            <AdminDepartmentDirectory
              departments={data.departments.map((department) => ({
                id: department.id,
                name: department.name,
                shortSummary: department.shortSummary,
                institution: {
                  name: department.institution.name
                },
                specialty: {
                  id: department.specialty.id,
                  name: department.specialty.name
                }
              }))}
              specialties={data.specialties.map((specialty) => ({
                id: specialty.id,
                name: specialty.name
              }))}
            />
          </Card>

          <Card>
            <h2 className="text-xl font-bold text-ink">ניהול מוסדות ותחומים</h2>
            <div className="mt-5 space-y-6">
              <div>
                <p className="text-sm font-semibold text-ink">מוסדות</p>
                <p className="mt-1 text-sm text-slate-600">בתי חולים, קופות חולים ומסגרות קהילה.</p>
                <div className="mt-4">
                  <InstitutionManagementForm />
                </div>
              </div>
              <div>
                <p className="text-sm font-semibold text-ink">תחומים</p>
                <p className="mt-1 text-sm text-slate-600">מופיעים בחיפוש, בטפסים ובדפי המחלקות.</p>
                <div className="mt-4">
                  <SpecialtyManagementForm />
                </div>
              </div>
            </div>
          </Card>
        </div>
      </AdminAccordionSection>

      <AdminAccordionSection title="נציגים ושיוכי מחלקות">
        <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
          <Card>
            <SectionHeading
              title="יצירת נציג/ת מחלקה"
              description="נציגים נוצרים רק מכאן. אין מסלול הרשמה עצמי לתפקיד הזה."
            />
            <div className="mt-6">
              <RepresentativeCreationForm
                departments={data.departments.map((department) => ({
                  id: department.id,
                  name: department.name,
                  specialty: {
                    name: department.specialty.name
                  },
                  institution: {
                    id: department.institution.id,
                    type: department.institution.type,
                    name: department.institution.name
                  }
                }))}
              />
            </div>
          </Card>

          <Card>
            <SectionHeading
              title="נציגים ושיוכי מחלקות"
              description="לכל נציג/ה בוחרים קודם מוסד, ואז מחלקות מתוך אותו מוסד."
            />
            <div className="mt-6 space-y-5">
              {data.representativeUsers.length === 0 ? (
                <QueueEmpty>עדיין לא נוצרו נציגי מחלקה.</QueueEmpty>
              ) : (
                data.representativeUsers.map((user) => (
                  <div key={user.id} className="rounded-2xl border border-brand-100 bg-brand-50/70 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-ink">{user.fullName}</p>
                        <p className="text-sm text-slate-600">{user.email}</p>
                        <p className="mt-1 text-sm text-slate-600">
                          {user.representativeProfile?.title ?? "ללא טייטל ציבורי"}
                        </p>
                      </div>
                      <Badge tone="success">נציג/ת מחלקה</Badge>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {user.representativeAssignments.map((assignment) => (
                        <span key={assignment.id} className="rounded-full border border-brand-100 bg-white px-3 py-2 text-xs font-semibold text-brand-900">
                          {assignment.department.institution.name} · {assignment.department.name}
                        </span>
                      ))}
                    </div>
                    <RepresentativeAssignmentForm
                      userId={user.id}
                      initialDepartmentIds={user.representativeAssignments.map((assignment) => assignment.departmentId)}
                      departments={data.departments.map((department) => ({
                        id: department.id,
                        name: department.name,
                        institution: {
                          id: department.institution.id,
                          name: department.institution.name
                        }
                      }))}
                    />
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </AdminAccordionSection>

      <AdminAccordionSection
        title="מועמדויות אחרונות"
        description="מועמדויות למשרות נשארות נמוך יותר בעמוד בשלב הזה."
        actionCount={data.stats.pendingOpeningApplications}
      >
        <div className="space-y-4">
          {data.recentOpeningApplications.length === 0 ? (
            <QueueEmpty>אין עדיין מועמדויות.</QueueEmpty>
          ) : (
            data.recentOpeningApplications.map((application) => (
              <div key={application.id} className="rounded-2xl bg-brand-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-ink">{application.fullName}</p>
                    <p className="text-sm text-slate-600">
                      {application.opening.department.institution.name} · {application.opening.department.name}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {application.isTopMatch ? <Badge tone="warning">Top match</Badge> : null}
                    {application.matchScore !== null ? <Badge tone="success">התאמה {application.matchScore}/100</Badge> : null}
                    <Badge tone="default">{openingApplicationStatusLabel(application.status)}</Badge>
                  </div>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {reviewerTypeLabel(application.applicantType)} · {application.phone}
                  {application.email ? ` · ${application.email}` : ""}
                </p>
                {application.matchShortSummary ? (
                  <p className="mt-3 rounded-2xl border border-brand-100 bg-white px-4 py-3 text-sm leading-7 text-slate-700">
                    <span className="font-semibold text-ink">סיכום התאמה: </span>
                    {application.matchShortSummary}
                  </p>
                ) : null}
                <div className="mt-4 flex flex-wrap gap-3 text-xs">
                  {application.files.map((file) => (
                    <Link key={file.id} href={`/api/files/${file.id}`} className="rounded-full border border-brand-200 px-3 py-2 font-semibold text-brand-800">
                      {file.originalName}
                    </Link>
                  ))}
                </div>
                <OpeningApplicationModerationForm
                  openingId={application.openingId}
                  applicationId={application.id}
                  currentStatus={application.status}
                />
              </div>
            ))
          )}
        </div>
      </AdminAccordionSection>

      <AdminAccordionSection title="משתמשים אחרונים">
        <a href="/admin/users" className="mb-4 inline-flex min-h-12 items-center rounded-lg bg-brand-800 px-5 font-bold text-white">חיפוש בכל המשתמשים וסינון לפי תפקיד</a>
        <div className="space-y-3">
          {data.users
            .filter((user) => user.roleKey !== "REPRESENTATIVE")
            .map((user) => (
              <div key={user.id} className="rounded-2xl bg-brand-50 p-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-ink">{user.fullName}</p>
                    <p className="text-sm text-slate-600">{user.email}</p>
                  </div>
                  <div className="text-left">
                    <Badge>{userRoleLabel(user.roleKey)}</Badge>
                    <p className="mt-2 text-xs text-slate-500">{formatDate(user.createdAt)}</p>
                  </div>
                </div>
                <UserRoleForm userId={user.id} currentRole={user.roleKey as "STUDENT" | "RESIDENT" | "SPECIALIST" | "ADMIN"} />
              </div>
            ))}
        </div>
      </AdminAccordionSection>

      <AdminAccordionSection title="לוג פעילות">
        <div className="space-y-3">
          {data.auditLogs.map((log) => (
            <div key={log.id} className="rounded-2xl bg-brand-50 p-4">
              <p className="font-semibold text-ink">{log.action}</p>
              <p className="mt-1 text-sm text-slate-600">
                {log.actor?.fullName ?? "מערכת"} · {log.entityType}
              </p>
              <p className="mt-2 text-xs text-slate-500">{formatDate(log.createdAt)}</p>
            </div>
          ))}
        </div>
      </AdminAccordionSection>
    </PageShell>
  );
}
