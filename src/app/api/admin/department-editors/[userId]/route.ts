import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth';
import { isEditorSameOrigin } from '@/lib/department-editor-fields';
import { setEditorGrant } from '@/server/department-editors/service';
import { editorFailure } from '@/server/department-editors/http';
export async function POST(request: Request, { params }: { params: Promise<{ userId: string }> }) {
  const session = await getSession();
  if (session?.role !== 'admin' || !isEditorSameOrigin(request)) return NextResponse.json({ error: 'גישה נדחתה.' }, { status: 403 });
  try {
    const { userId } = await params;
    const grant = await setEditorGrant(session.userId, userId, await request.json().catch(() => null));
    revalidatePath('/admin/department-editors');
    revalidatePath('/my-departments', 'layout');
    revalidatePath('/dashboard');
    return NextResponse.json({ message: grant.active ? 'הרשאת העריכה ניתנה.' : 'הרשאת העריכה בוטלה.' });
  } catch (error) { return editorFailure(error); }
}
