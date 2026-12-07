import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import policies from "@/content/legal-policies.json";
import { termsDocument } from "@/lib/terms-document";
import { SEARCH_TERMS_CONFIRMATION, SIGNUP_TERMS_CONFIRMATION, TERMS_NOTICE, TERMS_VERSION } from "@/lib/terms-consent";

export const TERMS_BROWSER_COOKIE = "hitmachut_terms_browser";
export const TERMS_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
type ConsentSubject = { type: "user" | "browser"; id: string };
type ConsentSource = "signup" | "department-search";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export function consentSubject(userId?: string | null, browserToken?: string): ConsentSubject | null {
  // An anonymous browser's consent must never stand in for another person's account.
  if (userId) return { type: "user", id: userId };
  if (browserToken && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(browserToken)) {
    return { type: "browser", id: hash(browserToken) };
  }
  return null;
}

export function searchConsentId(subject: ConsentSubject, version = TERMS_VERSION) {
  return `terms:${hash(JSON.stringify([subject.type, subject.id, "department-search", version]))}`;
}

export async function hasSearchConsent(userId?: string | null) {
  const token = (await cookies()).get(TERMS_BROWSER_COOKIE)?.value;
  const subject = consentSubject(userId, token);
  if (!subject) return false;
  const searchAcceptance = await prisma.auditLog.findUnique({
    where: { id: searchConsentId(subject) }, select: { id: true },
  });
  if (searchAcceptance) return true;
  if (!userId) return false;
  return Boolean(await prisma.auditLog.findFirst({
    where: {
      actorUserId: userId,
      action: "terms.accepted",
      AND: [
        { metadata: { path: ["source"], equals: "signup" } },
        { metadata: { path: ["version"], equals: TERMS_VERSION } },
        { metadata: { path: ["accepted"], equals: true } },
      ],
    },
    select: { id: true },
  }));
}

export async function recordTermsConsent(tx: Pick<Prisma.TransactionClient, "auditLog">, subject: ConsentSubject, source: ConsentSource) {
  const data = {
    actorUserId: subject.type === "user" ? subject.id : null,
    action: "terms.accepted",
    entityType: subject.type === "user" ? "User" : "TermsBrowser",
    entityId: subject.id,
    metadata: {
      accepted: true,
      version: TERMS_VERSION,
      source,
      notice: [...TERMS_NOTICE],
      confirmationText: source === "signup" ? SIGNUP_TERMS_CONFIRMATION : SEARCH_TERMS_CONFIRMATION,
      // Preserve the actual documents, not just a mutable URL or version label.
      termsDocument,
      ...(source === "signup" ? { privacyDocument: policies.privacy } : {}),
    },
  };
  if (source === "signup") return tx.auditLog.create({ data });
  // Retrying a request must preserve its original server timestamp.
  const id = searchConsentId(subject);
  return tx.auditLog.upsert({ where: { id }, create: { id, ...data }, update: {} });
}
