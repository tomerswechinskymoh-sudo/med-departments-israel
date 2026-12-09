import { Prisma, type RoleKey } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ADMIN_NOTIFICATION_EMAIL, adminNotificationMail, dailyEmailQuotaMail, type AdminMail } from '@/lib/admin-notification';
import { DAILY_EMAIL_QUOTA_NOTIFICATION, dailyEmailQuotaEventKey, utcEmailQuotaDay, type DailyEmailQuotaObservation } from '@/lib/email-quota';
import { getBaseUrl, sendTransactionalEmail } from '@/lib/services/email';
import { userRoleLabel } from '@/lib/query-labels';

type Tx = Prisma.TransactionClient;
async function queue(tx: Pick<Tx, 'adminNotification'>, type: 'REGISTRATION' | 'EXPERIENCE' | typeof DAILY_EMAIL_QUOTA_NOTIFICATION, entityId: string, eventKey: string, payload: AdminMail) {
  return tx.adminNotification.upsert({ where: { eventKey }, create: { eventKey, type, entityId, payload: payload as unknown as Prisma.InputJsonValue }, update: {} });
}

export async function tryDailyEmailQuotaNotification(observation: DailyEmailQuotaObservation) {
  if (observation.day !== utcEmailQuotaDay()) return;
  const eventKey = dailyEmailQuotaEventKey(observation.day);
  await queue(prisma, DAILY_EMAIL_QUOTA_NOTIFICATION, observation.day, eventKey, dailyEmailQuotaMail(observation));
  // Prioritize the warning while there is still quota left to deliver it.
  await dispatchAdminNotifications({ eventKey, limit: 1 });
}
export function registrationNotificationKey(user: { id: string; verificationSubmittedAt: Date | null }) {
  return `registration:${user.id}:${user.verificationSubmittedAt?.toISOString() ?? 'initial'}`;
}
export async function queueRegistrationNotification(tx: Tx, user: { id: string; fullName: string; email: string; roleKey: RoleKey; verificationSubmittedAt: Date | null }) {
  return queue(tx, 'REGISTRATION', user.id, registrationNotificationKey(user), adminNotificationMail('REGISTRATION', [`שם: ${user.fullName}`, `מייל: ${user.email}`, `תפקיד: ${userRoleLabel(user.roleKey)}`], `${getBaseUrl()}/admin#user-verifications`));
}
export async function queueExperienceNotification(tx: Tx, submission: { id: string; verificationStatus: string }, department: { name: string; institution: { name: string } }) {
  // The experience and its identifying/proof details stay in the admin panel.
  return queue(tx, 'EXPERIENCE', submission.id, `experience:${submission.id}`, adminNotificationMail('EXPERIENCE', [`מחלקה: ${department.name}`, `מוסד: ${department.institution.name}`, submission.verificationStatus === 'PENDING_PROOF' ? 'ממתינה גם להשלמת אסמכתא.' : 'האסמכתא התקבלה וממתינה לבדיקה.'], `${getBaseUrl()}/admin?review=${encodeURIComponent(submission.id)}#review-${encodeURIComponent(submission.id)}`));
}

export async function dispatchAdminNotifications(options: { eventKey?: string; retryNow?: boolean; limit?: number } = {}) {
  const now = new Date();
  const rows = await prisma.adminNotification.findMany({ where: {
    ...(options.eventKey ? { eventKey: options.eventKey } : {}),
    ...(options.retryNow ? {} : { attempts: { lt: 8 } }),
    OR: [
      { status: { in: ['PENDING', 'FAILED'] }, ...(options.retryNow ? {} : { nextAttemptAt: { lte: now } }) },
      { status: 'SENDING', leaseAt: { lt: new Date(now.getTime() - 5 * 60_000) } }
    ]
  }, orderBy: [{ type: 'asc' }, { createdAt: 'asc' }], take: Math.min(30, options.limit ?? 30) });
  let sent = 0, failed = 0;
  const started = Date.now();
  for (const row of rows) {
    if (Date.now() - started > 35_000) break;
    if (row.type === DAILY_EMAIL_QUOTA_NOTIFICATION && row.entityId !== utcEmailQuotaDay()) {
      await prisma.adminNotification.updateMany({ where: { id: row.id, status: row.status, attempts: row.attempts }, data: { status: 'EXPIRED', leaseAt: null } });
      continue;
    }
    if (sent + failed) await new Promise(resolve => setTimeout(resolve, 600));
    const claim = await prisma.adminNotification.updateMany({ where: { id: row.id, status: row.status, attempts: row.attempts }, data: { status: 'SENDING', leaseAt: new Date(), attempts: { increment: 1 } } });
    if (!claim.count) continue;
    try {
      const result = await sendTransactionalEmail({ ...(row.payload as unknown as AdminMail), to: ADMIN_NOTIFICATION_EMAIL, idempotencyKey: `admin-notification-${row.id}`, monitorDailyQuota: row.type !== DAILY_EMAIL_QUOTA_NOTIFICATION });
      if (!result.delivered) throw new Error('NOT_ACCEPTED');
      await prisma.adminNotification.update({ where: { id: row.id }, data: { status: 'SENT', sentAt: new Date(), leaseAt: null, lastError: null } });
      sent++;
    } catch {
      await prisma.adminNotification.update({ where: { id: row.id }, data: { status: 'FAILED', leaseAt: null, nextAttemptAt: new Date(Date.now() + Math.min(24 * 60 * 60_000, 5 * 60_000 * 2 ** row.attempts)), lastError: 'שליחת ההתראה לא הושלמה. ניתן לנסות שוב.' } });
      failed++;
    }
  }
  return { sent, failed };
}

// The event is already durable. A mail outage must not turn a successful
// registration or experience submission into a failed user request.
export async function tryAdminNotification(eventKey: string) {
  try {
    await dispatchAdminNotifications({ eventKey, limit: 1 });
    await dispatchAdminNotifications({ limit: 2 });
  }
  catch { console.error('admin_notification_delivery_deferred'); }
}
