import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { prisma } from '../../src/lib/prisma';
import { getDepartmentOptions, getDirectoryData, getDepartmentPageData, getDepartmentComparisonData } from '../../src/lib/queries';
import { clearPublicDataMemoryCache } from '../../src/lib/public-data-cache';
import { PERMANENT_DEPARTMENTS, PERMANENT_DEPARTMENT_IDS, PERMANENT_MISSING_DETAILS, permanentDepartmentDisplay, nationalWaitingMedian, permanentDepartmentForCsv } from '../../src/lib/permanent-departments';
import { importMasterCsvFiles } from '../../src/lib/server/master-csv-importer';
import { setEditorGrant, saveDepartmentEdits } from '../../src/server/department-editors/service';
import { projectVisibleSources } from '../../src/lib/source-visibility';
assert.equal(new URL(process.env.DATABASE_URL!).hostname, 'ep-dawn-moon-am9r8kep.c-5.us-east-1.aws.neon.tech');
const checks: string[] = [];
const realFetch = globalThis.fetch;
// The full-file absence test also encounters copied historical editors. No real
// mail is ever sent, and neither recipients nor message contents are recorded.
process.env.RESEND_API_KEY = 'isolated-test-no-real-mail'; process.env.EMAIL_FROM = 'test@example.invalid';
globalThis.fetch = async input => { assert.equal(String(input), 'https://api.resend.com/emails'); return new Response('{"id":"synthetic"}', { status: 200 }); };
async function main() {
  const originals = await prisma.department.findMany({ where: { id: { in: PERMANENT_DEPARTMENT_IDS } }, include: { institution: true, specialty: { include: { metrics: true } }, metrics: true, fieldOverrides: { select: { fieldKey: true, value: true } }, yearlyMetrics: true, heads: true } });
  assert.equal(originals.length, PERMANENT_DEPARTMENTS.length);
  const unsupplied = originals.filter(row => row.dataSourceNotes === PERMANENT_MISSING_DETAILS);
  assert.deepEqual(unsupplied.map(row => row.id).sort(), ['cmoelxhe20020nc0rfqlf8yq7', 'cmpnie1sg031h11de184qmwsu'].sort());
  for (const row of unsupplied) {
    assert.equal(row.dataSourceNotes, PERMANENT_MISSING_DETAILS);
    const hiddenSources = projectVisibleSources(row, { ima: false, imaFinance: false, imaExams: false, duns100: false });
    assert.equal(hiddenSources.dataSourceNotes, PERMANENT_MISSING_DETAILS);
    assert.equal(permanentDepartmentDisplay(hiddenSources).residentsCount, null);
    const view = permanentDepartmentDisplay(row);
    assert.equal(view.residentsCount, null); assert.equal(view.metrics.length, 0); assert.equal(view.yearlyMetrics.length, 0); assert.equal(view.heads.length, 0);
    assert(view.about.includes('לא סופקו')); assert(row.metrics.length === 0 || row.metrics.some(m => m.value !== null), 'Original source metrics remain in storage');
    assert(nationalWaitingMedian(row.specialty.metrics)?.includes('חציון ארצי לתחום'));
  }
  clearPublicDataMemoryCache();
  const options = await getDepartmentOptions(); for (const id of PERMANENT_DEPARTMENT_IDS) assert(options.some(d => d.id === id));
  console.log('permanent departments: source projection and directory options passed');
  const profiles: { id: string; slug: string; specialtyId: string; national: string | null }[] = [];
  for (const row of unsupplied) {
    const list = await getDirectoryData({ search: row.institution.name.includes('סורוקה') ? 'סורוקה' : 'פוריה', searchAcrossSpecialties: true });
    const card = list.find(d => d.id === row.id); assert(card); assert.equal(card.residentsCount, null); assert.equal(card.shlavAlephPassRate, null);
    console.log('permanent departments: missing-data directory card passed');
    const expected = nationalWaitingMedian(row.specialty.metrics); assert.equal(card.nationalWaitingMedian, expected);
    const profile = await getDepartmentPageData(row.slug, undefined, row.id); assert(profile); assert.equal(profile.residentsCount, null); assert.equal(profile.heads.length, 0);
    console.log('permanent departments: missing-data department profile passed');
    const comparison = await getDepartmentComparisonData({ departmentIds: [row.id] }); assert.equal(comparison.rows[0].medianWaitingTime, expected);
    console.log('permanent departments: labelled national comparison passed');
    profiles.push({ id: row.id, slug: profile.slug, specialtyId: row.specialtyId, national: expected });
  }
  checks.push('existing IDs reused without duplicates; cards, profiles, signup options and comparison include both departments');
  checks.push('unsupplied data is displayed as missing while original metrics and staff source records stay intact');
  checks.push('national specialty waiting medians are used and explicitly labelled as national');

  // Make both records eligible for the old stale-hide rule, then omit them from a
  // genuine full import. Their stored rows must remain exactly as they were.
  for (const row of originals) {
    await prisma.department.update({ where: { id: row.id }, data: { residentsCount: 5, importStableKey: `permanent-absence-test-${row.id}` } });
    await prisma.departmentMetric.updateMany({ where: { departmentId: row.id, metricKey: { in: ['מספר_מתמחים', 'residentsCount', 'activeResidentsCount'] } }, data: { value: 5, rawValue: '5' } });
  }
  const beforeAbsent = await prisma.department.findMany({ where: { id: { in: PERMANENT_DEPARTMENT_IDS } }, orderBy: { id: 'asc' } });
  const parent = await prisma.department.findFirstOrThrow({ where: { id: { notIn: PERMANENT_DEPARTMENT_IDS }, residentsCount: { gt: 0 }, specialty: { groupAsArray: false } }, include: { institution: true, specialty: true } });
  const header = readFileSync('Master_Dept.csv', 'utf8').split(/\r?\n/)[0].replace(/^\uFEFF/, '').split(',').map(v => v.replace(/^"|"$/g, ''));
  const values: Record<string, string> = { 'שם_מרכז_רפואי': parent.institution.name, 'תחום התמחות': parent.specialty.name, 'תת מחלקה': `בדיקת קיום קבוע ${Date.now()}`, 'מספר_מתמחים': '2' };
  const writeCsv = (source: Record<string, string>) => {
    const path = '/private/tmp/hitmachut-permanent-absence.csv';
    writeFileSync(path, [header, header.map(() => 'מקור בדיקה'), header.map(k => source[k] ?? '')].map(row => row.map(v => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n')); return path;
  };
  const result = await importMasterCsvFiles(prisma, { only: 'dept', departmentCsvPath: writeCsv(values) });
  assert.equal((result.department as { failed: number }).failed, 0);
  const afterAbsent = await prisma.department.findMany({ where: { id: { in: PERMANENT_DEPARTMENT_IDS } }, orderBy: { id: 'asc' } });
  assert.deepEqual(afterAbsent, beforeAbsent, 'Absent permanent departments must not be zeroed, hidden, or altered');
  checks.push('full MASTER import omitting permanent departments leaves their stored records unchanged');

  const fixture = JSON.parse(readFileSync('/private/tmp/hitmachut-history-fixture.json', 'utf8'));
  const cardiology = originals.find(d => d.id === permanentDepartmentForCsv('מרכז רפואי צפון', 'קרדיולוגיה', '')?.id)!;
  await setEditorGrant(fixture.admin.id, fixture.editor.id, { departmentId: cardiology.id, active: true });
  const d = await prisma.department.findUniqueOrThrow({ where: { id: cardiology.id } });
  await saveDepartmentEdits(fixture.editor.id, d.id, { version: d.updatedAt.toISOString(), changes: { residentsCount: 6, about: 'תיאור שסופק על ידי מנהל המחלקה בבדיקה' } });
  clearPublicDataMemoryCache();
  const updated = await getDepartmentPageData(d.slug, undefined, d.id); assert(updated); assert.equal(updated.residentsCount, 6); assert.equal(updated.about, 'תיאור שסופק על ידי מנהל המחלקה בבדיקה'); assert.equal(updated.publicContactPhone, null);
  checks.push('authorized manager can replace missing fields while untouched fields stay unsupplied');
  assert.equal(permanentDepartmentForCsv('מרכז רפואי צפון', 'קרדיולוגיה', '')?.id, cardiology.id);
  assert.equal(permanentDepartmentForCsv('מרכז רפואי צפון', 'קרדיולוגיה', 'טיפול נמרץ'), null);
  const soroka = originals.find(d => d.specialty.name.includes('שיקום'))!;
  const imported = await importMasterCsvFiles(prisma, { only: 'dept', departmentCsvPath: writeCsv({ 'שם_מרכז_רפואי': 'מרכז רפואי סורוקה', 'תחום התמחות': soroka.specialty.name, 'מספר_מתמחים': '4' }), departmentLimit: 1 });
  assert.equal((imported.department as { failed: number }).failed, 0);
  assert.equal((await prisma.department.findUniqueOrThrow({ where: { id: soroka.id } })).residentsCount, 4);
  assert.equal(await prisma.department.count({ where: { institutionId: soroka.institutionId, specialtyId: soroka.specialtyId } }), 1);
  checks.push('later file under the hospital alias updates the same permanent record without creating a duplicate');
  writeFileSync('/private/tmp/hitmachut-permanent-profile-fixture.json', JSON.stringify(profiles));
  const report = { passed: true, isolatedBranch: true, productionWrites: 0, realEmailsSent: 0, checks };
  writeFileSync('docs/permanent-departments-20261214/integration.json', JSON.stringify(report, null, 2)); console.log(JSON.stringify(report));
}
main().catch(e => { console.error(e.code ?? e.name, e.message?.split('\n').slice(-6).join('\n')); process.exitCode = 1; }).finally(async () => { globalThis.fetch = realFetch; await prisma.$disconnect(); });
