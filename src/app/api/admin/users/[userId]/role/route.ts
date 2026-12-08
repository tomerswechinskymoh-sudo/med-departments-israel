import { revalidatePath } from "next/cache";
import { setManagedUserRole, UserRoleError } from "@/lib/server/user-role-management";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { hasValidSameOrigin } from "@/lib/security";
import { adminUserRoleSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const session = await getSession();

  if (!session || session.role !== "admin") {
    return NextResponse.json({ error: "גישה נדחתה." }, { status: 403 });
  }
  if (!hasValidSameOrigin(request)) {
    return NextResponse.json({ error: "בקשה לא תקינה." }, { status: 403 });
  }

  const { userId } = await params;
  const body = await request.json().catch(() => null);
  const parsed = adminUserRoleSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "קלט לא תקין." }, { status: 400 });
  }

  try {
    await setManagedUserRole(session.userId, userId, parsed.data.role);
    revalidatePath('/admin');
    revalidatePath('/admin/users');
    revalidatePath('/admin/department-editors');
    revalidatePath('/dashboard');
    return NextResponse.json({ message: 'תפקיד המשתמש עודכן.' });
  } catch (error) {
    return NextResponse.json({ error: error instanceof UserRoleError ? error.message : 'עדכון התפקיד נכשל. נסו שוב.' }, { status: error instanceof UserRoleError ? error.status : 500 });
  }
}
