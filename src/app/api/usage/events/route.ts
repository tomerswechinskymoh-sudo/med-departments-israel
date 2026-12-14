import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit';
import { recordUsageBatch } from '@/server/usage-analytics/collection';
import { usageState, privateHeaders } from '@/server/usage-analytics/state';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin || request.headers.get('sec-fetch-site') === 'cross-site') return NextResponse.json({ error: 'גישה נדחתה.' }, { status: 403 });
  if (Number(request.headers.get('content-length'))>32768) return new NextResponse(null,{status:413});
  const limit = checkRateLimit(request, 'usage-events', { limit: 240, windowMs: 60_000 });
  if (!limit.ok) return rateLimitResponse(limit.retryAfter);
  try {
    const state = await usageState(request);
    if (!state.enabled) return new NextResponse(null, { status: 204, headers: privateHeaders });
    const text = await request.text();
    if (Buffer.byteLength(text) > 32768) return new NextResponse(null, { status: 413 });
    const result = await recordUsageBatch(state.identity === 'guest' ? null : state.identity, JSON.parse(text));
    return NextResponse.json({ recorded: result.count }, { status: result.staleIdentity ? 409 : 200, headers: privateHeaders });
  } catch (error) {
    return NextResponse.json({ recorded: 0 }, { status: error instanceof ZodError || error instanceof SyntaxError ? 400 : 503, headers: privateHeaders });
  }
}
