import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { normalizeUsagePath, normalizeUsageTarget, usageBatchSchema, USAGE_RETENTION_DAYS } from '@/lib/usage-analytics';
export async function recordUsageBatch(identity: string | null, payload: unknown) {
  const batch = usageBatchSchema.parse(payload);
  if (batch.identity !== (identity ?? 'guest')) return { staleIdentity: true, count: 0 };
  const now = new Date();
  const data = batch.events.flatMap(event => {
    const path = normalizeUsagePath(event.path); if (!path) return [];
    const eventDate = new Date(event.occurredAt);
    return [{ id: event.id, sessionId: event.sessionId, userId: identity, kind: event.kind, path,
      target: event.kind === 'CLICK' ? normalizeUsageTarget(event.target) : null,
      action: event.kind === 'CLICK' ? event.action ?? 'button' : null,
      element: event.kind === 'CLICK' ? event.element ?? null : null,
      occurredAt: Math.abs(now.getTime()-eventDate.getTime()) <= 5*60_000 ? eventDate : now,
    }];
  });
  if (!data.length) return { staleIdentity: false, count: 0 };
  const result = await prisma.usageEvent.createMany({ data, skipDuplicates: true });
  return { staleIdentity: false, count: result.count };
}
// The database claim prevents a cleanup on every request/serverless instance.
// No timer or additional third-party service is needed. Reads exclude expired
// records immediately; the next active day removes them from live storage.
export async function pruneUsageEvents(now = new Date()) {
  const claim = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    INSERT INTO "UsageMaintenance" (id,last_pruned_at) VALUES ('global',${now})
    ON CONFLICT (id) DO UPDATE SET last_pruned_at=EXCLUDED.last_pruned_at
    WHERE "UsageMaintenance".last_pruned_at < ${new Date(now.getTime()-24*60*60_000)} RETURNING id
  `);
  if (!claim.length) return 0;
  try {
    return (await prisma.usageEvent.deleteMany({ where: { receivedAt: { lt: new Date(now.getTime()-USAGE_RETENTION_DAYS*24*60*60_000) } } })).count;
  } catch (error) {
    await prisma.usageMaintenance.updateMany({ where: { id: 'global', lastPrunedAt: now }, data: { lastPrunedAt: new Date(0) } });
    throw error;
  }
}
