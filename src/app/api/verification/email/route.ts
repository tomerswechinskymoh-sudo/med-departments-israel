import { queueRegistrationNotification, registrationNotificationKey, tryAdminNotification } from '@/lib/server/admin-notifications';
import { NextResponse } from "next/server";
import { VerificationStatus } from "@prisma/client";
import { createAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const maxDuration = 60;

export async function GET(request: Request) {
  const rateLimit = checkRateLimit(request, "verification:email", {
    limit: 12,
    windowMs: 60 * 60 * 1000
  });
  if (!rateLimit.ok) {
    return rateLimitResponse(rateLimit.retryAfter);
  }

  const url = new URL(request.url);
  const token = url.searchParams.get("token")?.trim();

  if (!token) {
    return NextResponse.redirect(new URL("/login?verificationError=missing", request.url));
  }

  const user = await prisma.user.findUnique({
    where: {
      emailVerificationToken: token
    }
  });

  if (!user || (user.emailVerificationExpiresAt && user.emailVerificationExpiresAt < new Date())) {
    return NextResponse.redirect(new URL("/login?verificationError=expired", request.url));
  }

  const updated = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    const current = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
    if (current.emailVerificationToken !== token || (current.emailVerificationExpiresAt && current.emailVerificationExpiresAt < new Date())) return false;
    await tx.user.update({ where: { id: user.id }, data: {
      emailVerified: true, emailVerifiedAt: new Date(), emailVerificationToken: null, emailVerificationExpiresAt: null,
      // A late email confirmation must never undo an admin decision or reopen document access.
      ...([VerificationStatus.VERIFIED, VerificationStatus.REJECTED].includes(current.verificationStatus as "VERIFIED" | "REJECTED") ? {} : { verificationStatus: VerificationStatus.PENDING_ADMIN_REVIEW })
    }});
    if (![VerificationStatus.VERIFIED, VerificationStatus.REJECTED].includes(current.verificationStatus as 'VERIFIED' | 'REJECTED')) await queueRegistrationNotification(tx, current);
    return true;
  });
  if (!updated) return NextResponse.redirect(new URL("/login?verificationError=expired", request.url));

  await tryAdminNotification(registrationNotificationKey(user));

  await createAuditLog({
    actorUserId: user.id,
    action: "user.email_verified",
    entityType: "User",
    entityId: user.id
  });

  return NextResponse.redirect(new URL("/login?verified=1", request.url));
}
