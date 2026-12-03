import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { isEditorSameOrigin } from '@/lib/department-editor-fields';
import { canEditDepartment, saveDepartmentCommittee } from '@/server/department-editors/service';
import { editorFailure, refreshDepartmentEditor } from '@/server/department-editors/http';
export async function POST(request: Request, { params }: { params: Promise<{ departmentId: string }> }) {
  const session = await getSession();
  const { departmentId } = await params;
  if (!session || !isEditorSameOrigin(request) || !await canEditDepartment(session.userId, departmentId)) return NextResponse.json({ error: 'אין לך הרשאת עריכה למחלקה זו, או שההרשאה בוטלה.' }, { status: 403 });
  try {
    const committee = await saveDepartmentCommittee(session.userId, departmentId, await request.json().catch(() => null));
    refreshDepartmentEditor(departmentId);
    return NextResponse.json({ committee, message: committee.active ? 'הוועדה פורסמה בעמוד המחלקה.' : 'הוועדה הוסרה מהתצוגה הציבורית.' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return editorFailure(error); }
}
