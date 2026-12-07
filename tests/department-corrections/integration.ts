import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { prisma } from '../../src/lib/prisma';
import { hashPassword } from '../../src/lib/password';
import { saveDepartmentEdits, setEditorGrant } from '../../src/server/department-editors/service';
import { CorrectionError, reviewCorrection, lockDepartment } from '../../src/server/department-editors/corrections';
import { preserveDepartmentImport, respondToImport, sendDepartmentImportEmails } from '../../src/server/department-editors/import-reviews';
import { importMasterCsvFiles } from '../../src/lib/server/master-csv-importer';
import { masterUploadText } from '../../src/lib/server/master-upload-file';
import { backfillCorrections } from '../../src/server/department-editors/backfill-corrections';

assert.equal(new URL(process.env.DATABASE_URL!).hostname.replace('-pooler.', '.'), 'ep-steep-star-amlfpk98.c-5.us-east-1.aws.neon.tech');
const checks: string[] = [];
const originalFetch = globalThis.fetch;
const delivered: { key: string; to: string; text: string }[] = [];
let failMail = false;
process.env.RESEND_API_KEY = 'isolated-fake-key'; process.env.EMAIL_FROM = 'test@example.invalid';
globalThis.fetch = async (input, init) => {
  assert.equal(String(input), 'https://api.resend.com/emails', 'No external calls permitted');
  const body = JSON.parse(init!.body as string);
  // Transport is fully stubbed: never send mail to users copied into the branch.
  if (failMail) return new Response('{}', { status: 503 });
  delivered.push({ key: (init!.headers as Record<string, string>)['Idempotency-Key'], to: body.to[0], text: body.text });
  return new Response('{"id":"synthetic"}', { status: 200 });
};
async function main() {
  const users: Record<string, string> = {};
  for (const roleKey of ['ADMIN', 'RESIDENT', 'STUDENT'] as const) {
    const passwordHash = await hashPassword('Editor-Isolated-Test-2026!');
    users[roleKey] = (await prisma.user.upsert({ where: { email: `editor-${roleKey.toLowerCase()}@example.invalid` }, create: { email: `editor-${roleKey.toLowerCase()}@example.invalid`, passwordHash, fullName: `בדיקת תיקונים ${roleKey}`, roleKey, emailVerified: true, verificationStatus: 'VERIFIED' }, update: { passwordHash } })).id;
  }
  const parent = await prisma.department.findFirstOrThrow({ where: { residentsCount: { gt: 0 }, specialty: { groupAsArray: false } }, include: { institution: true, specialty: true } });
  const suffix = Date.now().toString();
  const target = await prisma.department.create({ data: { name: `מחלקת בדיקה ${suffix}`, slug: `correction-test-${suffix}`, importStableKey: `correction-test-${suffix}`, institutionId: parent.institutionId, specialtyId: parent.specialtyId, shortSummary: 'מקור', about: 'תיאור המקור', practicalInfo: '', residentsCount: 3 } });
  await setEditorGrant(users.ADMIN, users.RESIDENT, { departmentId: target.id, active: true });
  const department = () => prisma.department.findUniqueOrThrow({ where: { id: target.id } });
  const save = async (changes: object) => saveDepartmentEdits(users.RESIDENT, target.id, { version: (await department()).updatedAt.toISOString(), changes });
  const latest = () => prisma.departmentEditReview.findFirstOrThrow({ where: { departmentId: target.id }, orderBy: { createdAt: 'desc' } });
  const deny = async (fn: () => Promise<unknown>, status: number) => assert.rejects(fn, e => e instanceof CorrectionError && e.status === status);
  await save({ about: 'תיאור שנערך', publicContactPhone: '03-5555000', residentsCount: 7 });
  let edit = await latest(); assert.equal(edit.status, 'PENDING_REVIEW'); assert.equal((await department()).about, 'תיאור שנערך');
  await deny(() => reviewCorrection(users.STUDENT, edit.id, edit.updatedAt.toISOString(), 'APPROVE', edit.changes), 403);
  await reviewCorrection(users.ADMIN, edit.id, edit.updatedAt.toISOString(), 'APPROVE', { about: 'תיאור שאושר', publicContactPhone: '03-5555000', residentsCount: 8 });
  assert.equal((await department()).residentsCount, 8); checks.push('immediate publish, pending admin review, admin amend/approve, non-admin denied');
  await save({ about: 'תיקון לדחייה' }); edit = await latest();
  await reviewCorrection(users.ADMIN, edit.id, edit.updatedAt.toISOString(), 'REJECT', edit.changes);
  assert.equal((await department()).about, 'תיאור שאושר'); checks.push('reject restores previous value and protected override');
  const batch = async (incoming: Record<string, string | number | null>, absent = false) => {
    const b = await prisma.dataImportBatch.create({ data: { sourceType: 'OTHER', target: 'CUSTOM', rawText: 'synthetic', extractionInstruction: 'Isolated synthetic test' } });
    await prisma.$transaction(async tx => { await lockDepartment(tx, target.id); await preserveDepartmentImport(tx, target.id, b.id, incoming, absent); }, { timeout: 30000 });
    return prisma.departmentImportReview.findFirstOrThrow({ where: { batchId: b.id, departmentId: target.id } });
  };
  const keepActions = (r: { currentValues: unknown }) => Object.fromEntries(Object.keys(r.currentValues as object).map(k => [k, 'KEEP' as const]));
  let review = await batch({ about: 'תיאור בקובץ', residentsCount: 0 });
  assert.equal((review.importedValues as Record<string, unknown>).residentsCount, 0);
  assert(!('publicContactPhone' in (review.importedValues as object)));
  await deny(() => respondToImport(users.STUDENT, review.id, keepActions(review)), 403);
  await deny(() => respondToImport(users.RESIDENT, review.id, { about: 'KEEP' }), 400);
  await deny(() => respondToImport(users.RESIDENT, review.id, { ...keepActions(review), publicContactPhone: 'IMPORT' }), 400);
  await respondToImport(users.RESIDENT, review.id, keepActions(review)); assert.equal((await department()).residentsCount, 8);
  await deny(() => respondToImport(users.RESIDENT, review.id, keepActions(review)), 409);
  review = await batch({ about: 'תיאור בקובץ', residentsCount: 0 });
  await respondToImport(users.RESIDENT, review.id, { ...keepActions(review), about: 'IMPORT', residentsCount: 'IMPORT' });
  assert.equal((await department()).residentsCount, 0); assert.equal((await department()).about, 'תיאור בקובץ'); assert.equal((await latest()).status, 'PENDING_REVIEW');
  checks.push('KEEP and IMPORT persist; zero distinct from missing; foreign, incomplete, unavailable and replay responses denied');
  const old = await batch({ about: 'ישן' }); review = await batch({ about: 'חדש' });
  assert.equal((await prisma.departmentImportReview.findUniqueOrThrow({ where: { id: old.id } })).status, 'SUPERSEDED');
  await deny(() => respondToImport(users.RESIDENT, old.id, keepActions(old)), 409);
  await save({ about: 'נערך לאחר המייל' }); await deny(() => respondToImport(users.RESIDENT, review.id, keepActions(review)), 409);
  checks.push('new upload supersedes old request; later manual change invalidates stale response');
  review = await batch({}, true);
  await setEditorGrant(users.ADMIN, users.RESIDENT, { departmentId: target.id, active: false });
  await deny(() => respondToImport(users.RESIDENT, review.id, keepActions(review)), 403);
  const skipped = await sendDepartmentImportEmails(prisma, review.batchId); assert.equal(skipped.skipped, 1);
  await setEditorGrant(users.ADMIN, users.RESIDENT, { departmentId: target.id, active: true });
  review = await batch({ about: 'חדש ממייל' }); failMail = true;
  assert.equal((await sendDepartmentImportEmails(prisma, review.batchId)).failed, 1);
  failMail = false; assert.equal((await sendDepartmentImportEmails(prisma, review.batchId)).sent, 1);
  const n = delivered.length; assert.equal((await sendDepartmentImportEmails(prisma, review.batchId)).sent, 0); assert.equal(delivered.length, n);
  assert.equal(delivered.at(-1)!.key, `department-import-${review.id}`); assert(delivered.at(-1)!.text.includes(review.id));
  checks.push('revocation enforced; mail failure durable, retry works and successful mail is not resent');
  // Real importer path, using a synthetic department and the actual MASTER header.
  const header = readFileSync('Master_Dept.csv', 'utf8').split(/\r?\n/)[0].replace(/^\uFEFF/, '').split(',').map(v => v.replace(/^"|"$/g, ''));
  const source: Record<string, string> = { 'שם_מרכז_רפואי': parent.institution.name, 'תחום התמחות': parent.specialty.name, 'תת מחלקה': `בדיקת קובץ ${suffix}`, 'מספר_מתמחים': '4', 'כמה מילים על המערך': 'תיאור מקור מהאקסל', 'מייל איש קשר': 'excel@example.invalid' };
  const csv = [header, header.map(() => 'מקור בדיקה'), header.map(k => source[k] ?? '')].map(row => row.map(v => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
  const csvPath = '/private/tmp/hitmachut-corrections-test.csv'; writeFileSync(csvPath, csv);
  const runImport = () => importMasterCsvFiles(prisma, { only: 'dept', departmentCsvPath: csvPath, departmentLimit: 1 });
  let result = await runImport(); assert.equal((result.department as { failed: number }).failed, 0); assert.equal((result.department as { imported: number }).imported, 1);
  const imported = await prisma.department.findFirstOrThrow({ where: { name: { contains: `בדיקת קובץ ${suffix}` } } });
  await setEditorGrant(users.ADMIN, users.RESIDENT, { departmentId: imported.id, active: true });
  await saveDepartmentEdits(users.RESIDENT, imported.id, { version: imported.updatedAt.toISOString(), changes: { about: 'מידע ידני מוגן', publicContactEmail: 'manual@example.invalid', residentsCount: 11 } });
  const originalEdit = await prisma.departmentEditReview.findFirstOrThrow({ where: { departmentId: imported.id }, orderBy: { createdAt: 'desc' } });
  await reviewCorrection(users.ADMIN, originalEdit.id, originalEdit.updatedAt.toISOString(), 'APPROVE', originalEdit.changes);
  result = await runImport(); assert.equal((result.department as { failed: number }).failed, 0);
  const after = await prisma.department.findUniqueOrThrow({ where: { id: imported.id } }); assert.equal(after.about, 'מידע ידני מוגן'); assert.equal(after.publicContactEmail, 'manual@example.invalid'); assert.equal(after.residentsCount, 11);
  const importedReview = await prisma.departmentImportReview.findFirstOrThrow({ where: { departmentId: imported.id, status: 'PENDING' } });
  assert.equal((importedReview.importedValues as Record<string, unknown>).about, 'תיאור מקור מהאקסל'); assert.equal((importedReview.importedValues as Record<string, unknown>).residentsCount, 4);
  assert.equal(importedReview.emailState, 'SENT');
  await runImport(); assert.equal(await prisma.departmentImportReview.count({ where: { departmentId: imported.id } }), 2);
  checks.push('real MASTER import retains approved values, snapshots incoming values, emails on each upload');
  const wb = new ExcelJS.Workbook(), sheet = wb.addWorksheet('MASTER_Dept'); sheet.addRow(['code', 'text', 'zero']); sheet.addRow(['0012', 'שלום, "טקסט"', 0]);
  const xlsx = new File([await wb.xlsx.writeBuffer()], 'master.xlsx'); const text = await masterUploadText(xlsx, 'dept'); assert(text.includes('"0012"')); assert(text.includes('"שלום, ""טקסט"""')); assert(text.includes('"0"'));
  wb.addWorksheet('Other'); await masterUploadText(new File([await wb.xlsx.writeBuffer()], 'master.xlsx'), 'dept');
  checks.push('XLSX reads correct sheet and preserves text, quotes, leading zeros and zero');
  // Existing historical logs are protected only when current values still match.
  const beforeBackfill = await prisma.department.findUniqueOrThrow({ where: { id: parent.id } });
  await backfillCorrections(prisma, true); assert.deepEqual(await prisma.department.findUniqueOrThrow({ where: { id: parent.id } }), beforeBackfill);
  assert.equal((await backfillCorrections(prisma, true)).matchedFields, 0); checks.push('legacy backfill leaves data unchanged and is idempotent');
  const browserReview = await batch({ about: 'תיאור להשוואה בדפדפן', residentsCount: 5, publicContactPhone: '03-1234567' });
  await save({ shortSummary: 'תיקון לבדיקה בפאנל' });
  // shortSummary was not among the requested comparison fields, so remains valid.
  const fixture = { users, target: { id: target.id, slug: target.slug }, reviewId: browserReview.id, editId: (await latest()).id };
  writeFileSync('/private/tmp/hitmachut-corrections-fixture.json', JSON.stringify(fixture));
  writeFileSync('docs/department-profile-editing-20261207/integration.json', JSON.stringify({ passed: true, isolatedBranch: true, realEmailsSent: 0, checks }, null, 2));
  console.log(JSON.stringify({ passed: true, checks }));
}
main().catch(e => { console.error(e.code ?? e.name, e.message?.split('\n').slice(-8).join('\n'), e.stack?.split('\n').filter((s: string) => s.includes('/tests/')).join('\n')); process.exitCode = 1; }).finally(async () => { globalThis.fetch = originalFetch; await prisma.$disconnect(); });
