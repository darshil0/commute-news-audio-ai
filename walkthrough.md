# Security & Verification Walkthrough (`v2.0.0`)

**Verification Suites**: `npm run lint` (`tsc --noEmit`), `npm test` (`src/utils/search.test.ts` + `scripts/sit_verify.ts`), `npm run build`, `npm run check:secrets`, `npm audit --audit-level=high`

---

## Safeguards Implemented & Verified

| Area | Primary Files | What Was Resolved |
| --- | --- | --- |
| **Session Secret, Revocation & Memory-Only Tokens** | `server.ts`, `src/context/AppContext.tsx`, `src/components/ProfilePanel.tsx` | Strictly requires 32+ char `TOKEN_SECRET` unless `NODE_ENV` is `development`/`test` (per-process `crypto.randomBytes(32)` fallback); signs HMAC-SHA256 v1 tokens (`{sub, iat, exp, tv, v:1}`) kept solely in React memory; supports `/api/auth/change-password`, `/api/auth/logout-all`, and `DELETE /api/auth/account` via `tokenVersion` revocation. |
| **Fail-Closed AI Auth, Quotas & Readability Isolation** | `server.ts`, `src/components/IntakePanel.tsx`, `src/components/HomeDashboard.tsx` | Requires Bearer auth on `/api/articles/*` by default (`ALLOW_ANON_AI=false`) plus per-user/day AI quotas; validates SSRF/DNS/pinned-IP/ports (`ALLOWED_FETCH_PORTS`) & `422` content-types; parses HTML via `@mozilla/readability` + `linkedom` inside `<source_text>` tags; requires explicit `allowGrounded: true` opt-in on `FETCH_FAILED` and badges `"grounded"` summaries. |
| **600k PBKDF2, Username Allowlist & Path Confinement** | `server.ts`, `src/components/ProfilePanel.tsx` | Uses PBKDF2-SHA256 at 600,000 iterations (upgrading legacy 100k hashes on login), dummy-hash timing equalization on unknown/long usernames, `/^[a-z0-9_-]{3,32}$/` + reserved prototype key checks, and `DATA_DIR + path.sep` directory confinement. |
| **Optimistic Sync Concurrency, Zod Validation & TTS Checks** | `server.ts`, `src/lib/api.ts`, `src/types.ts` | Validates sync envelopes/items and AI JSON outputs with Zod (`SyncSaveRequestSchema`, `SyncDataSchema`, `SyncEnvelopeSchema`); serializes writes via `withUserSyncLock` + `baseRev` / `409 SYNC_CONFLICT` merge-and-retry; safeguards `"unavailable"` reads; verifies TTS voice names (`400 INVALID_VOICE`), `0.5–2.0` speed, binary audio headers, and `audio/*` MIME types. |
| **Persistent 90-Day Tombstones & Account Isolation** | `src/lib/db.ts`, `src/context/AppContext.tsx` | Persists `syncRev` and deletion tombstones in IndexedDB + sync payloads (pruned after **90 days / max 1,000 entries**), paired with timestamp merges and automatic local library cleanup on account switches. |
| **HTTP Headers, Health Probe & CI Secret Scanning** | `server.ts`, `scripts/check_bundle_secrets.ts`, `.github/workflows/ci.yml` | Enforces `helmet` strict CSP in non-dev modes, `Cache-Control: no-store` on `/api`, `X-Request-Id`, configurable `TRUST_PROXY` (`0` default), `GET /healthz` storage readiness, and `npm run check:secrets` over `dist/`. |

---

## Automated Verification Traces

### 1. URL Extraction Protection, Readability & Explicit Grounding (`POST /api/articles/extract`)

1. Unauthenticated requests to `/api/articles/*` fail closed with HTTP `401` (`AUTH_REQUIRED`) unless `ALLOW_ANON_AI=true`.
2. `resolveSafePublicIp` checks `http:`/`https:`, rejects embedded credentials (`INVALID_URL_CREDENTIALS`), verifies `ALLOWED_FETCH_PORTS`, rejects metadata hostnames and private IPv4/IPv6 ranges, and runs `dns.lookup(..., { all: true })` (failing closed with `400` on DNS errors).
3. `requestWithPinnedIp` connects using the pinned IP callback, checks up to 3 redirect hops, validates `422 UNSUPPORTED_CONTENT_TYPE`, enforces a 2 MB download limit, extracts article text via `@mozilla/readability` + `linkedom`, and wraps text inside `<source_text>`.
4. On fetch failure without `allowGrounded: true`, the endpoint returns `502 FETCH_FAILED`; `IntakePanel` reveals `#use-grounded-fallback-btn` so the user can explicitly opt into Search Grounding, and `HomeDashboard` discloses `"grounded"` items.
5. `scripts/sit_verify.ts` confirms HTTP `401` on unauthenticated AI calls, `400` SSRF blocks across `file://`, `127.0.0.1`, `[::1]`, `[::ffff:127.0.0.1]`, `169.254.169.254`, `metadata.google.internal`, RFC 1918/CGNAT ranges, and unresolvable hostnames, plus TTS `400 INVALID_VOICE` and speed bounds.

### 2. Auth Confinement, Zod Schema Validation, Sync Locking & `/healthz`

1. `GET /healthz` verifies `storage.checkHealth()` and responds `200` (`{"status":"ok","storage":"ok"}`).
2. `POST /api/auth/register` rejects traversal/invalid usernames (`../evil`) and out-of-bounds passwords (`< 8` or `> 256` chars) with HTTP `400`.
3. `GET /api/sync/get` and `POST /api/sync/save` reject missing or tampered/revoked tokens with HTTP **`401`** and `WWW-Authenticate: Bearer`, reject malformed sync payloads/items with HTTP `400`, enforce `baseRev` matching with HTTP **`409 SYNC_CONFLICT`** (`{ serverRev, snapshot }`), and perform per-user locked atomic temp-file writes inside `DATA_DIR + path.sep`.
4. `scripts/sit_verify.ts` verifies unit assertions (`buildAudioDataUrl` filtering `text/html`, search tokenization, keyboard shortcut guards) alongside full authenticated sync round-trips and conflict detection.
