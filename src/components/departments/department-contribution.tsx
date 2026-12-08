import { contributionYear, type ContributionSummary } from '@/lib/department-contribution';

export function DepartmentContributionBadge({ contribution, isArray = false }: { contribution?: ContributionSummary | null; isArray?: boolean }) {
  if (!contribution) return null;
  return <p data-department-contribution className="mt-3 inline-flex max-w-full items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold leading-6 text-emerald-900"><span aria-hidden="true">✦</span><span>{isArray ? (contribution.departmentCount === 1 ? 'עדכון ממחלקה אחת במערך' : `עדכונים מ־${contribution.departmentCount} מחלקות במערך`) : 'המחלקה שותפה לעדכון המידע'} · {contributionYear(contribution.latestUpdate)}</span></p>;
}

export function DepartmentContributionBanner({ departments, isArray }: { departments: Array<{ id: string; name: string; updatedAt: string }>; isArray: boolean }) {
  if (!departments.length) return null;
  return <aside aria-label="עדכוני מידע מטעם המחלקה" data-department-contribution className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-5 text-emerald-950">
    <p className="text-lg font-bold"><span aria-hidden="true">✦ </span>{isArray ? 'מחלקות במערך שותפות לעדכון המידע' : 'המחלקה שותפה לעדכון המידע'}</p>
    <p className="mt-1 text-sm leading-7">תודה לצוותים שמשתפים מידע ועוזרים להכיר טוב יותר את המחלקה ואת אפשרויות ההתמחות.</p>
    <ul className="mt-2 space-y-1 text-sm font-semibold">{departments.map(department => <li key={department.id}>{isArray ? `${department.name} · ` : ''}עדכון אחרון מטעם המחלקה: {contributionYear(department.updatedAt)}</li>)}</ul>
  </aside>;
}
