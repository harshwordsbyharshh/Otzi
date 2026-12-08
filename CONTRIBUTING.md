# Contributing to ÖTZI

Thank you for maintaining the ÖTZI codebase. Please follow these engineering and safety standards when making changes.

## Development Workflow

1. **Branching:** Never commit directly to `master` or push unverified changes to production. Create a feature or fix branch from an up-to-date checkpoint.
2. **Environment Safety:**
   - Never run automated tests, Playwright scripts, or manual form submissions/uploads against production Supabase or Cloudinary credentials.
   - Always use an isolated staging Supabase project and test Cloudinary account when testing write/auth/upload flows (see [docs/TESTING.md](docs/TESTING.md)).
3. **Code Standards:**
   - Preserve ÖTZI's visual design system (`#000000`, `#c1122f` primary fill/accent, `#ef3b52` accessible foreground text, `#262626` borders, `0px` border radius, `Space Grotesk` / `Hanken Grotesk`).
   - Keep `"use server"` modules cleanly separated from pure testable business logic in `lib/` (e.g., `lib/leads/submitLead.ts`).
   - Use `import type` and explicit `.ts` relative extensions inside `lib/` modules executed directly under Node 24's `node --test`.
   - Never leak database internals or PII in client-facing errors or `console.error` logs.

## Required Pre-PR Checks

```bash
npx tsc --noEmit
npm run lint
npm test
npm audit --omit=dev
npm run build
```

All TypeScript checks, ESLint rules (`0` warnings), Node tests, and production Next.js builds must pass cleanly before merging.
