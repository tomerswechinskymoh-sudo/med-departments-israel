# Terms acceptance — 2026-12-07

Registration now displays the supplied four-paragraph terms notice alongside the existing required acceptance checkbox. Successful registration records the acceptance in the same database transaction as the account and verification document.

Only signed-out visitors are asked to accept terms before the server loads or renders department search data. Signed-in accounts proceed directly because agreement is required during registration. Stored signup acceptance is recognized across devices; existing accounts are also exempt without creating historical consent events. The checkbox starts unchecked. Continue waits for persistence and a fresh server verification; failure leaves the gate in place. Closing the dialog returns home without recording consent. Search parameters survive acceptance.

Acceptance is stored in AuditLog under terms.accepted with a server timestamp, source (signup or department-search), terms version, exact notice, confirmation wording and complete terms snapshot. Registration additionally snapshots the privacy policy. Signed-in consent is tied to the server-authenticated account and works across browsers. Anonymous consent uses a random HttpOnly, Secure-in-production, SameSite=Lax cookie (one year); only its hash is stored as the browser subject. Anonymous consent never substitutes for a signed-in account's acceptance. Repeated search acceptance is idempotent and retains the first timestamp. Existing users have no retroactively invented registration acceptance.

The existing AuditLog table and primary-key index are reused; no database schema migration or historical-data backfill is required. Version changes require changing TERMS_VERSION. Privacy and cookie pages document the added recording and persistence.

Validation:
- Production build and TypeScript passed.
- Seven upload validation tests passed.
- Existing registration upload browser suite: 16 scenarios each in Chrome desktop, Chrome mobile simulation and WebKit iPhone simulation; all submissions intercepted.
- Eight integration/browser groups passed against isolated Neon branch br-mute-rain-amhup60j: first visit/cancel; keyboard and failed persistence; anonymous persistence/idempotency/filter retention; mobile/cookie clearing; invalid versions and origins; signup exemption across devices, legacy-account exemption without fabricated records, and signed-out gating; transactional rollback; signup consent enforcement and document snapshots.
- No production accounts or consent records were created during pre-release validation; outbound test email was suppressed.

To inspect a user's recorded acceptances, query AuditLog where action = 'terms.accepted' and actor_user_id matches the intended user; metadata.source distinguishes signup from department search. created_at is the acceptance time. Read-only review should retrieve only the fields required for the inquiry.

Correction: signed-in users no longer see the search prompt. Production build passed; isolated browser checks verified registration consent across browsers, older accounts without backfilled events, and signed-out gating. The final signup check encountered a temporary isolated database connection failure; a connection check and targeted retry passed with HTTP 200 and one stored acceptance, without changing production registration logic.
