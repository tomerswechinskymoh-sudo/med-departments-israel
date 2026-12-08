"use client";

import { SPECIALIST_ROLE_LABEL, type ManagedUserRole } from "@/lib/user-roles";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function UserRoleForm({
  userId,
  currentRole
}: {
  userId: string;
  currentRole: ManagedUserRole;
}) {
  const router = useRouter();
  const [role, setRole] = useState(currentRole);
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => setRole(currentRole), [currentRole]);

  async function submitRole() {
    setIsPending(true);
    setMessage(null);

    try {
      const response = await fetch(`/api/admin/users/${userId}/role`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error ?? 'עדכון התפקיד נכשל.');
      setMessage(payload?.message ?? 'תפקיד המשתמש עודכן.');
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'עדכון התפקיד נכשל. נסו שוב.');
    } finally { setIsPending(false); }
  }

  return (
    <div data-user-role-id={userId} className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="תפקיד המשתמש"
          disabled={isPending}
          value={role}
          onChange={(event) => setRole(event.target.value as typeof currentRole)}
          className="rounded-2xl border border-brand-100 bg-white px-4 py-2 text-sm outline-none"
        >
          <option value="STUDENT">סטודנט/ית / סטאז'ר/ית</option>
          <option value="RESIDENT">מתמחה</option>
          <option value="SPECIALIST">{SPECIALIST_ROLE_LABEL}</option>
          <option value="ADMIN">אדמין</option>
        </select>
        <button
          type="button"
          onClick={submitRole}
          disabled={isPending}
          className="rounded-full border border-brand-200 px-4 py-2 text-sm font-semibold text-brand-800 disabled:opacity-60"
        >
          {isPending ? "שומר..." : "עדכון תפקיד"}
        </button>
      </div>
      {message ? <p role="status" className="text-xs text-slate-500">{message}</p> : null}
    </div>
  );
}
