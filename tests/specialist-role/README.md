# Specialist account role

Specialists use `RoleKey.SPECIALIST`, displayed as `רופא בכיר / מומחה`. Signup, approval, deletion-ledger reconciliation, sessions and administrator changes share the same role mapping. Department editing still depends on individual department grants.

Existing users are corrected only when their recorded professional status is `specialist` and their role is `STUDENT` or `RESIDENT`. Administrators and representatives retain their roles. The correction changes only `roleKey` and its update timestamp, with a per-user audit entry.

Release order matters: apply the two additive migrations (enum, then catalog), deploy the compatible Prisma client/application, then run the account backfill. Do not backfill while an older application is serving production. Do not remove the enum when rolling back; restore compatible application code before reverting any affected account roles.

Validation:

- `node --import tsx --test tests/specialist-role/roles.test.ts tests/signup-options/validation.test.ts`
- `npx tsc --noEmit --pretty false` and `npm run build`
- `integration.ts` runs only against its exact isolated Neon branch. It creates synthetic accounts, tests real signup/approval/restoration and prevents real email delivery.
- `browser.ts` uses the isolated fixture and localhost:3098 to test the admin selector, existing/fresh sessions, retained editing grants, rejected unauthorized changes and narrow/wide layouts.
- `migrate.ts` defaults to a read-only preflight, requires an exact database host and verifies migration history and account/department fingerprints. Apply only with `APPLY_SPECIALIST_MIGRATION=1`; production also requires `SPECIALIST_DB_TARGET=production` and `SPECIALIST_BACKUP_BRANCH`.
- `backfill.ts` defaults to a dry run. Apply with `APPLY_SPECIALIST_BACKFILL=1` only after successful deployment. Production additionally requires the backup branch and verified `SPECIALIST_DEPLOYED_COMMIT`. It checks account fields, unaffected roles, grants and department fingerprints after applying.

Keep database credentials in private temporary environment files, never in reports or source control. Reports are written to `docs/specialist-role-20261208/`.
