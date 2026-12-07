import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { isEditorSameOrigin } from '@/lib/department-editor-fields';
import { sendDepartmentImportEmails } from '@/server/department-editors/import-reviews';
export const maxDuration = 300;
export async function POST(request: Request) {
  if ((await getSession())?.role !== 'admin' || !isEditorSameOrigin(request)) return NextResponse.json({ error: 'גישה נדחתה.' }, { status: 403 });
  return NextResponse.json(await sendDepartmentImportEmails());
}
