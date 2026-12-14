import { after, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { USAGE_PREFERENCE_COOKIE } from '@/lib/usage-analytics';
import { pruneUsageEvents } from '@/server/usage-analytics/collection';
import { usageState, privateHeaders } from '@/server/usage-analytics/state';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const state = await usageState(request);
    after(async () => { try { await pruneUsageEvents(); } catch { /* Measurement never blocks the site. */ } });
    return NextResponse.json(state, { headers: privateHeaders });
  } catch { return NextResponse.json({ enabled: false }, { status: 503, headers: privateHeaders }); }
}
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') return NextResponse.json({ error: 'גישה נדחתה.' }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.enabled !== 'boolean' || Object.keys(body).length !== 1) return NextResponse.json({ error: 'בחירה לא תקינה.' }, { status: 400 });
  try {
    const session = await getSession();
    if (session) await prisma.usagePreference.upsert({ where: { userId: session.userId }, create: { userId: session.userId, enabled: body.enabled }, update: { enabled: body.enabled } });
    const response = NextResponse.json({ enabled: body.enabled }, { headers: privateHeaders });
    response.cookies.set(USAGE_PREFERENCE_COOKIE, body.enabled ? 'on' : 'off', { path: '/', httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365*24*60*60 });
    return response;
  } catch { return NextResponse.json({ error: 'לא ניתן לשמור את ההעדפה כרגע.' }, { status: 503 }); }
}
