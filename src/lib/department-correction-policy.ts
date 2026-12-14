// Two calendar years from the editor's save, never from an import or admin approval.
export function correctionProtectionEnds(editedAt: Date): Date {
  const end = new Date(editedAt);
  const month = end.getUTCMonth();
  end.setUTCFullYear(end.getUTCFullYear() + 2);
  if (end.getUTCMonth() !== month) end.setUTCDate(0);
  return end;
}

export const IMPORT_POLICY_KEY = '$policy';
export type ImportPolicyContext = {
  lastEditorUpdateAt: string;
  retainedFields: string[];
  replacedFields: string[];
};
export function importPolicyContext(versions: unknown): ImportPolicyContext | null {
  const value = (versions as Record<string, unknown> | null)?.[IMPORT_POLICY_KEY] as ImportPolicyContext | undefined;
  return value && typeof value.lastEditorUpdateAt === 'string' &&
    Array.isArray(value.retainedFields) && Array.isArray(value.replacedFields) ? value : null;
}
export function importResponseFields(current: object, versions: unknown): string[] {
  return Object.keys(current).filter(key => typeof (versions as Record<string, unknown> | null)?.[key] === 'string');
}
