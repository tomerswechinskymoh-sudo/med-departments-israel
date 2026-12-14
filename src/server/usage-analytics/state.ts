import { cookies } from 'next/headers';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { USAGE_PREFERENCE_COOKIE } from '@/lib/usage-analytics';
export const privateHeaders = { 'Cache-Control': 'private, no-store' };
export async function usageState(request: Request) {
  const session = await getSession();
  const preference = session ? await prisma.usagePreference.findUnique({ where: { userId: session.userId }, select: { enabled: true } }) : null;
  const browserEnabled = (await cookies()).get(USAGE_PREFERENCE_COOKIE)?.value !== 'off';
  const privacySignal = request.headers.get('dnt') === '1' || request.headers.get('sec-gpc') === '1';
  return { identity: session?.userId ?? 'guest', enabled: browserEnabled && (preference?.enabled ?? true) && !privacySignal, signedIn: Boolean(session), privacySignal };
}
