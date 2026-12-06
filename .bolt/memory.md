# Project memory

## Product intent & audience

- Vite + React app with an Express server backend.
- Server functionality includes user registration/login (auth), URL fetching with safety checks (blocking unsafe URLs), and a "sync" feature; uses article extraction (`@mozilla/readability` + `linkedom`) to parse page content.
- Audience not explicitly stated; inferred general web users of a content/sync app.

## Brand personality & voice

- No explicit brand context inferred yet.

## Visual design & UX direction

- No distinct visual/UX patterns inferred yet from this turn.

## Decisions, constraints & rationale

- Server stack: Express with `helmet` (security headers), `zod` (input validation), `@mozilla/readability` + `linkedom` (HTML parsing/article extraction) — all are required dependencies.
- Server has an integration test suite; frontend has 17 unit tests. Verification workflow: type-check → tests → production build (web + server).
- A prior blocking issue (dev server crash from four undeclared dependencies) was fixed by installing `helmet`, `zod`, `@mozilla/readability`, `linkedom`.

## Open questions & assumptions

- No `.bolt/prompt` exists yet; no authoritative user instructions stored.
- Exact product scope of the "sync" feature and its data flow are not yet known.
- Auth implementation details (session vs token, storage) not yet captured.
- Deployment target and environment configuration (ports, secrets) not yet documented.