import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { revalidatePath } from 'next/cache';
import { revalidatePublicDataCache } from '@/lib/public-data-cache-invalidation';
import { EditorError } from './service';
export function editorFailure(error: unknown) {
  if (error instanceof ZodError) return NextResponse.json({ error: error.issues[0]?.message ?? 'קלט לא תקין.' }, { status: 400 });
  if (error instanceof EditorError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error('Department editor save failed', error instanceof Error ? error.name : 'unknown', typeof error === 'object' && error && 'code' in error ? error.code : '');
  return NextResponse.json({ error: 'השמירה נכשלה. אפשר לנסות שוב.' }, { status: 500 });
}
export function refreshDepartmentEditor(departmentId: string) {
  revalidatePublicDataCache();
  revalidatePath('/departments/[slug]', 'page');
  revalidatePath('/departments');
  revalidatePath('/compare');
  revalidatePath(`/my-departments/${departmentId}`);
  revalidatePath('/admin/department-corrections');
}
