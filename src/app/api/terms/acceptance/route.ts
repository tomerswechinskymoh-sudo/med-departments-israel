import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { TERMS_VERSION } from "@/lib/terms-consent";
import { consentSubject, hasSearchConsent, recordTermsConsent, TERMS_BROWSER_COOKIE, TERMS_COOKIE_MAX_AGE } from "@/lib/server/terms-consent";

export async function GET() {
  try {
    const session = await getSession();
    const accepted = await hasSearchConsent(session?.userId);
    // Exemption from the prompt is distinct from a documented acceptance event.
    return NextResponse.json({ accepted, required: !session && !accepted, version: TERMS_VERSION }, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return NextResponse.json({ error: "לא ניתן לבדוק את האישור כרגע. נסו שוב." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ error: "בקשה לא תקינה." }, { status: 403 });
  }
  const limit = checkRateLimit(request, "terms:acceptance", { limit: 30, windowMs: 60_000 });
  if (!limit.ok) return rateLimitResponse(limit.retryAfter);
  const body = await request.json().catch(() => null);
  if (body?.accepted !== true || body?.version !== TERMS_VERSION) {
    return NextResponse.json({ error: "יש לאשר את התנאים העדכניים. אם העמוד נשאר פתוח, רעננו אותו ונסו שוב." }, { status: 400 });
  }
  try {
    const session = await getSession();
    const existingToken = (await cookies()).get(TERMS_BROWSER_COOKIE)?.value;
    const token = consentSubject(null, existingToken) ? existingToken! : randomUUID();
    const subject = consentSubject(session?.userId, token)!;
    const acceptance = await recordTermsConsent(prisma, subject, "department-search");
    const response = NextResponse.json({ accepted: true, version: TERMS_VERSION, acceptedAt: acceptance.createdAt.toISOString() }, {
      headers: { "Cache-Control": "private, no-store" },
    });
    if (!session) response.cookies.set(TERMS_BROWSER_COOKIE, token, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: TERMS_COOKIE_MAX_AGE,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "האישור לא נשמר. נסו שוב כדי להמשיך לחיפוש." }, { status: 503 });
  }
}
