import { contributionYear, summarizeContributions, type ContributionSummary } from '@/lib/department-contribution';

export function DepartmentContributionBadge({ contribution, title }: { contribution?: ContributionSummary | null; title?: string }) {
  if (!contribution) return null;
  return <aside aria-label="עדכוני מידע מטעם המחלקה" data-department-contribution className="department-contribution-badge" title={title}>
    <span aria-hidden="true">✦</span>
    <span>המחלקה משתפת נתונים נוספים ב־{contributionYear(contribution.latestUpdate)}</span>
  </aside>;
}

export function DepartmentContributionBanner({ departments }: { departments: Array<{ id: string; name: string; updatedAt: string }>; isArray: boolean }) {
  return <DepartmentContributionBadge
    contribution={summarizeContributions(departments)}
    title={departments.map(department => `${department.name} · עדכון אחרון מטעם המחלקה: ${contributionYear(department.updatedAt)}`).join('\n')}
  />;
}
