import { contributionYear, summarizeContributions, type ContributionSummary } from '@/lib/department-contribution';

export function DepartmentContributionBadge({ contribution, isArray = false, title }: { contribution?: ContributionSummary | null; isArray?: boolean; title?: string }) {
  if (!contribution) return null;
  return <aside aria-label="עדכוני מידע מטעם המחלקה" data-department-contribution className="department-contribution-badge" title={title}>
    <span aria-hidden="true">✦</span>
    <span>{isArray ? (contribution.departmentCount === 1 ? 'עדכון ממחלקה אחת במערך' : `עדכונים מ־${contribution.departmentCount} מחלקות במערך`) : 'המחלקה שותפה לעדכון המידע'} · {contributionYear(contribution.latestUpdate)}</span>
  </aside>;
}

export function DepartmentContributionBanner({ departments, isArray }: { departments: Array<{ id: string; name: string; updatedAt: string }>; isArray: boolean }) {
  return <DepartmentContributionBadge
    contribution={summarizeContributions(departments)}
    isArray={isArray}
    title={departments.map(department => `${department.name} · עדכון אחרון מטעם המחלקה: ${contributionYear(department.updatedAt)}`).join('\n')}
  />;
}
