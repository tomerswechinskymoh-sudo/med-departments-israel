# User directory, department contributions and administrator alerts

The shared administrator directory at `/admin/users` and `/admin/department-editors` searches all users by name/email, combines exact account-role and active-department-grant filters, and paginates 25 rows. Existing role and grant services remain authoritative.

Department recognition requires an editor grant that existed at submission time and a current field override belonging to a non-rejected edit. Administrator-only updates and Excel imports do not earn recognition. Revocation does not erase the historical contribution, but rejecting all fields does. The displayed year is the year of that edit in Israel time, not the year represented by every imported metric. Array cards explicitly count contributing departments; profiles list their names and years.

Owner notifications go only to the address requested in this task. Registration alerts are enqueued atomically when email verification moves the account into admin review; approved/rejected accounts are not reopened. Experiences enqueue an alert in the same transaction as saving the submission, with or without a proof. Experience text, contributor identity and verification documents stay in the admin panel.

The database outbox is durable and deduplicated by event. Delivery is attempted immediately after commit, with a provider idempotency key and a five-minute claim lease. Failures do not turn a successful submission into an error. Due retries are drained on subsequent events and after an administrator opens the dashboard, with exponential backoff and a manual retry action. There is no separate scheduled job or desktop automation dependency. Existing historical registrations/reviews are not backfilled into notifications.

Validation uses the exact isolated Neon host guarded in migrate.ts/integration.ts. Integration and browser tests create synthetic fixtures only there; Resend is intercepted, so no real email is sent. Run unit tests, integration, TypeScript, a production build and browser.ts against localhost:3098. Do not run TypeScript concurrently with a Next build because the build regenerates .next/types.

Apply the additive notification migration before deploying the new code. migrate.ts defaults to a preflight, checks migration history and data fingerprints, and requires APPLY_ADMIN_ALERTS_MIGRATION=1 to apply. Production additionally requires ADMIN_ALERTS_DB_TARGET=production and an ADMIN_ALERTS_BACKUP_BRANCH recovery point. Never commit database credentials or temporary fixture files.
