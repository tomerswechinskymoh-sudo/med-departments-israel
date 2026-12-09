# Daily email quota warning

Every site's transactional email now uses the shared sender. Successful Resend responses report account-wide usage in `x-resend-daily-quota` on the Free plan. At 80 or more of the 100 daily emails, the sender persists a warning in the existing AdminNotification outbox and immediately attempts delivery to the configured owner address. No additional account permissions, polling job, or local desktop automation is required.

The unique event key uses Resend's UTC calendar day. Concurrent sends share one warning, provider retries share one idempotency key, and the warning's own send does not recurse. Failed warnings use the existing retry workflow; stale warnings expire instead of using the following day's quota. The warning is sent while roughly 20 messages remain; it also consumes one message. This is a warning mechanism, not a reservation or a pause on concurrent user emails. It observes website sends; sending from another service alone does not run this website hook.

The absent daily header on a paid plan does not create a warning. Existing pending warnings can still be retried for their original UTC day. Failed warning persistence/delivery never turns an already accepted original message into a failed operation. The message includes a current-usage/upgrade link and the next midnight UTC reset shown in Israel time.

No database migration is required. Unit tests cover parsing, the threshold, paid plans, UTC boundaries and email content. Integration tests use the explicitly guarded isolated Neon host, a synthetic future clock and intercepted fetch; no real emails are sent and no production data is changed.

Run `node --import tsx --test tests/email-quota/unit.test.ts` and, with the isolated database URL loaded privately, `node --import tsx tests/email-quota/integration.ts`. Then run the production build. Documentation: https://resend.com/docs/api-reference/rate-limit and https://resend.com/docs/knowledge-base/account-quotas-and-limits.
