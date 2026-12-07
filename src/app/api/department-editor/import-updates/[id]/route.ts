import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { isEditorSameOrigin } from '@/lib/department-editor-fields';
import { respondToImport } from '@/server/department-editors/import-reviews';
import { CorrectionError } from '@/server/department-editors/corrections';
import { refreshDepartmentEditor } from '@/server/department-editors/http';
import { revalidatePath } from 'next/cache';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !isEditorSameOrigin(request)) return NextResponse.json({ error: 'גישה נדחתה.' }, { status: 403 });
  const body = z.object({ actions: z.record(z.enum(['KEEP', 'IMPORT'])) }).strict().safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: 'יש לבחור פעולה לכל שדה.' }, { status: 400 });
  try {
    const id = (await params).id;
    const departmentId = await respondToImport(session.userId, id, body.data.actions);
    refreshDepartmentEditor(departmentId); revalidatePath(`/my-departments/import-updates/${id}`); revalidatePath('/admin/department-corrections');
    return NextResponse.json({ message: 'הבחירות נשמרו.' });
  } catch (error) { return NextResponse.json({ error: error instanceof CorrectionError ? error.message : 'לא ניתן לשמור כעת.' }, { status: error instanceof CorrectionError ? error.status : 500 }); }
}
