import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { hasValidSameOrigin } from '@/lib/security';
import { dispatchAdminNotifications } from '@/lib/server/admin-notifications';
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!hasValidSameOrigin(request) || (await getSession())?.role !== 'admin') return NextResponse.json({ error: 'גישה נדחתה.' }, { status: 403 });
  return NextResponse.json(await dispatchAdminNotifications({ retryNow: true }));
}
