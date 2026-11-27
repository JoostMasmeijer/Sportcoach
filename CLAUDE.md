# Coach app — guidance for AI assistants

- **Public repo: never commit personal data.** No training data, health info, coach profile,
  personal thresholds (HRmax, distance limits from a physio), home coordinates, e-mail addresses
  or secrets — not in code, seeds, tests, fixtures or commit messages. Test data is fictitious.
  Personal values are entered through the app (Instellingen) and live only in the database.
- UI text is Dutch; code and comments may be English.
- Only these services: Supabase (Frankfurt), GitHub (Pages + Actions), Polar AccessLink v3, Open-Meteo.
  No other SaaS, analytics, external fonts or CDNs. €0 cost.
- Every public table has `user_id` + RLS (`tests/db.test.ts` enforces this). Secrets go in the
  `private` schema or Supabase/GitHub secrets.
- Shared analysis logic lives in `supabase/functions/_shared/core/` as plain TypeScript (no Deno or
  browser APIs) so both the app and Edge Functions use the same rules. Unit-test it.
- Run `npm test` and `npm run build` before committing.
