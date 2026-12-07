import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { isEditorSameOrigin } from '@/lib/department-editor-fields';
import { reviewCorrection, CorrectionError } from '@/server/department-editors/corrections';
import { refreshDepartmentEditor } from '@/server/department-editors/http';
import { revalidatePath } from 'next/cache';
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (session?.role !== 'admin' || !isEditorSameOrigin(request)) return NextResponse.json({ error: 'גישה נדחתה.' }, { status: 403 });
  const parsed = z.object({ version: z.string().datetime(), decision: z.enum(['APPROVE', 'REJECT']), changes: z.unknown() }).strict().safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'קלט לא תקין.' }, { status: 400 });
  try {
    const departmentId = await reviewCorrection(session.userId, (await params).id, parsed.data.version, parsed.data.decision, parsed.data.changes);
    refreshDepartmentEditor(departmentId); revalidatePath('/admin/department-corrections');
    return NextResponse.json({ message: 'התיקון טופל והנתונים נשמרו.' });
  } catch (error) { return NextResponse.json({ error: error instanceof CorrectionError ? error.message : error instanceof z.ZodError ? error.issues[0]?.message : 'לא ניתן לשמור כעת.' }, { status: error instanceof CorrectionError ? error.status : error instanceof z.ZodError ? 400 : 500 }); }
}
