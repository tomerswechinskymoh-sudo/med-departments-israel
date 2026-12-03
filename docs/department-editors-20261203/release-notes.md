# Department editing permissions — 2026-12-03

Administrators can find an existing user at `/admin/department-editors`, choose a department, and grant or revoke editing permission. The permission is separate from the user's existing role. A granted user gets an entry in navigation and the personal dashboard leading to `/my-departments`.

Editors can update the department's resident count, average senior count, department-specific stage A/B pass rates, professor percentage, expected positions, description and public contact details. Only changed fields are saved. Percentage values distinguish zero from unknown. Expected positions accept a number or an ordered range. Department exam values remain separate from national specialty exam values. Manual count updates are attributed to the department. Updated descriptions within an array appear for the individual department alongside the shared array description.

Editors can publish a dated committee, update it, or remove it from public display. Active future committees appear on the department page and participate in the existing upcoming-committee directory priority. Past committees stop appearing publicly. The administrator's grant selects an exact department ID; the Rabin picker supplementation does not broaden editing permissions.

Each write checks the current user and exact department grant on the server and requires the same origin. Grant changes and content saves lock the same user row, so a revoked permission cannot authorize a later save. Revision checks reject stale submissions. Grants, revocations, data changes and committee edits are audited. No existing account roles or permissions are assigned by this release.

As explicitly requested, expected-position labels now display 2027 while continuing to use the existing 2026 data keys and values. Historical resident charts and source dates are unchanged.

The additive Prisma migration creates `DepartmentEditorGrant` and `DepartmentCommittee` with foreign keys and indexes. It changes no existing rows. It was tested on the isolated Neon branch `department-editors-20261203`. Production deployment requires applying this exact migration before publishing the new application.

Validation: 29 unit tests (validation, source separation and existing Rabin picker behavior); isolated database integration for grants, revocation, department isolation, stale revisions, persistence, audit and unchanged specialty/other-department data; Chrome desktop/mobile workflow with synthetic accounts covering the admin grant UI, all requested fields, public display, array descriptions, committees and immediate revocation; production build. Temporary database configurations and test credentials remain outside the repository. Generated local evidence is stored alongside this release note.
