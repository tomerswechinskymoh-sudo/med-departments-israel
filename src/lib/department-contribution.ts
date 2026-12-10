export type ContributionSummary = { departmentCount: number; latestUpdate: string };
export function compareContributingDepartments(left: { contribution?: ContributionSummary | null }, right: { contribution?: ContributionSummary | null }, sort?: string) {
  return !sort || sort === 'recommended' ? Number(Boolean(right.contribution)) - Number(Boolean(left.contribution)) : 0;
}
export function summarizeContributions(values: Array<{ updatedAt: string }>): ContributionSummary | null {
  const dates = values.map(value => value.updatedAt).filter(date => Number.isFinite(new Date(date).getTime()));
  return dates.length ? { departmentCount: dates.length, latestUpdate: dates.sort((a, b) => Date.parse(b) - Date.parse(a))[0] } : null;
}
export function contributionYear(date: string) {
  return new Intl.DateTimeFormat('en', { timeZone: 'Asia/Jerusalem', year: 'numeric' }).format(new Date(date));
}
