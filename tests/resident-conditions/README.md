# Combined resident conditions

The national specialty panel and the hospital/specialty panel use the same server reader. Published, verified native resident reviews with the structured conditions questionnaire join the reviewed external survey's numeric answers. Students, interns, legacy ratings, pending submissions and unverified reviews do not enter the pooled conditions. The hospital summary retains the verified-viewer gate. Recommendation stars and approved experience text keep their existing rules.

Each metric is calculated from its own valid answers and report years. Medians are recalculated from all numeric observations; means use unrounded observations. External inputs must reconcile with the existing approved aggregate (count, value, years and calculation flag), and unpublished external metrics cannot contribute. The response status is a text-publication decision and is not used to select numeric answers. Gross/net salary remain separate. No raw encrypted source data, identities or respondent-level details enter the public DTO.

Source wording changes only when native conditions contribute. Combined metrics show how many reports came from each source. Counts are labeled reports because anonymous historical responses cannot be deduplicated against site authors. Specialty-only and campus boundaries use the existing canonical catalog and effective-hospital mapping; a local combined panel explicitly covers the hospital's whole specialty.

The separate site-only conditions panel was removed. Contribution badges retain their small yellow style and placement, with the text “המחלקה משתפת נתונים נוספים ב־” followed by the stored update year. Contributing departments/arrays are first in the default/recommended directory order; explicit rating, review, openings and research sorts remain unchanged. Filtered array cards use the full array's contribution status.

Run `node --import tsx --test tests/resident-conditions/conditions.test.ts tests/resident-conditions/combined.test.ts tests/external-survey/public-national.test.ts tests/external-survey/local-scope.test.ts tests/external-survey/publication.test.ts tests/staz-survey/recommendation.test.ts tests/admin-features/unit.test.ts`.

Run `node --import tsx tests/resident-conditions/combined.integration.ts` only with the guarded isolated Neon connection. Synthetic writes are inside a rolled-back transaction; no real emails or production writes occur. Then run the production build. No database migration is needed.
