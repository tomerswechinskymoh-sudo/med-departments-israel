'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { CorrectionReviewForm } from './correction-review-form';
import type { CorrectionValues } from '@/lib/department-correction-fields';
type PendingCorrection = {
  id: string; departmentId: string; heading: string; author: string; date: string; version: string;
  before: CorrectionValues; proposed: CorrectionValues; finalValues: CorrectionValues; activeFields: string[];
};
export function PendingCorrections({ reviews, count, page }: { reviews: PendingCorrection[]; count: number; page: number }) {
  const [handled, setHandled] = useState<string[]>([]);
  const visible = reviews.filter(row => !handled.includes(row.id));
  const remaining = count - reviews.filter(row => handled.includes(row.id)).length;
  return <section aria-label="עריכות הממתינות לבדיקה" className="space-y-4">
    <h2 className="text-2xl font-bold">ממתינות לבדיקה — {remaining}</h2>
    {handled.length > 0 && <p role="status">העריכה טופלה ונשמרה בהיסטוריה. <a className="underline" href="/admin/department-corrections?history=1#correction-history">צפייה ביומן העריכות</a></p>}
    {visible.map(r => <Card key={r.id} className="space-y-4" data-pending-correction={r.id}>
      <h3 className="text-xl font-bold">{r.heading}</h3><p>עודכן על ידי {r.author} · {r.date}</p>
      <Link className="underline" href={`/my-departments/${r.departmentId}`}>לעריכת כל נתוני המחלקה</Link>
      <CorrectionReviewForm {...r} onReviewed={() => setHandled(previous => [...new Set([...previous, r.id])])} />
    </Card>)}
    {!visible.length && <p>אין עריכות הממתינות לבדיקה בעמוד זה.</p>}
    <nav aria-label="עמודי עריכות ממתינות" className="flex gap-5">{page > 1 && <Link href={`?page=${page - 1}`}>הקודם</Link>}{page * 20 < remaining && <Link href={`?page=${page + 1}`}>הבא</Link>}</nav>
  </section>;
}
