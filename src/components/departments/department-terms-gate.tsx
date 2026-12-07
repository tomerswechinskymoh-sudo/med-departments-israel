"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { TermsNotice } from "@/components/content/terms-notice";
import { Modal } from "@/components/ui/modal";
import { SEARCH_TERMS_CONFIRMATION, TERMS_VERSION } from "@/lib/terms-consent";

export function DepartmentTermsGate() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancel = useCallback(() => { if (!saving) router.push("/"); }, [router, saving]);

  async function accept() {
    if (!checked || saving) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/terms/acceptance", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepted: true, version: TERMS_VERSION }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.accepted !== true || result?.version !== TERMS_VERSION) {
        throw new Error(result?.error || "האישור לא נשמר. נסו שוב כדי להמשיך לחיפוש.");
      }
      const verification = await fetch("/api/terms/acceptance", { cache: "no-store" });
      const status = await verification.json().catch(() => null);
      if (!verification.ok || status?.accepted !== true || status?.version !== TERMS_VERSION) {
        throw new Error("לא ניתן לזהות את האישור שנשמר. ודאו שעוגיות האתר מותרות בדפדפן ונסו שוב.");
      }
      // A fresh server request checks persistence before rendering any search data.
      window.location.reload();
    } catch (cause) {
      setError(cause instanceof TypeError ? "לא ניתן לשמור את האישור. בדקו את החיבור לאינטרנט ונסו שוב." : cause instanceof Error ? cause.message : "האישור לא נשמר. נסו שוב כדי להמשיך לחיפוש.");
      setSaving(false);
    }
  }

  return (
    <>
      <p className="py-12 text-center text-slate-600">לפני תחילת חיפוש המחלקות יש לאשר את תנאי השימוש.</p>
      <noscript>יש להפעיל JavaScript בדפדפן כדי לאשר את התנאים ולהמשיך לחיפוש.</noscript>
      <Modal open title="תנאי שימוש" description="לפני שמתחילים לחפש מחלקות, יש לקרוא ולאשר את התנאים." onClose={cancel} className="max-w-2xl">
        <div dir="rtl" className="space-y-5">
          <TermsNotice />
          <Link href="/terms" target="_blank" rel="noopener noreferrer" className="inline-block text-sm underline">לתנאי השימוש המלאים (נפתח בלשונית חדשה)</Link>
          <label className="flex items-start gap-3 rounded-2xl border border-brand-100 bg-brand-50 p-4 text-sm font-semibold leading-6">
            <input type="checkbox" checked={checked} onChange={(event) => setChecked(event.target.checked)} disabled={saving} className="mt-1 h-5 w-5 shrink-0 accent-brand-700" />
            <span>{SEARCH_TERMS_CONFIRMATION}</span>
          </label>
          <p className="text-xs leading-6 text-slate-600">האישור ומועדו יישמרו במערכת. למשתמש מחובר האישור משויך לחשבון; ללא התחברות הוא משויך לדפדפן זה. <Link href="/privacy#terms-consent" target="_blank" rel="noopener noreferrer" className="underline">פרטים על שמירת האישור</Link></p>
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={accept} disabled={!checked || saving} className="rounded-2xl bg-brand-700 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "שומר את האישור..." : "אישור והמשך לחיפוש"}</button>
            <button type="button" onClick={cancel} disabled={saving} className="rounded-2xl border border-brand-100 px-5 py-3 text-sm font-semibold">חזרה לעמוד הבית</button>
          </div>
        </div>
      </Modal>
    </>
  );
}
