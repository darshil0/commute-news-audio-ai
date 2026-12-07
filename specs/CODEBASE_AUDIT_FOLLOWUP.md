# Codebase Audit Follow-Up

## Scope and Status

This document originally tracked follow-up items from the snapshot at commit `392e6cfc5375ba60646d204a4432fa15e091dcd2`. All listed items were implemented in release `v1.9.4` (`DEF-26` through `DEF-38`) and subsequently hardened/expanded in **`v2.0.0`** (`DEF-39` through `DEF-44` in `specs/SYSTEM_SPEC.md`, `specs/IMPLEMENTATION_PLAN.md`, and `specs/VALIDATION_CHECKLIST.md`).

## Summary of Completed Changes

- **Search Unit Tests & Tokenization (`src/utils/search.ts`, `src/utils/search.test.ts`)**:
  - Updated `tokenize()` to strip leading/trailing punctuation (`!?;:"'()[]{}`), matching `src/utils/search.test.ts` expectations cleanly.
  - Added `src/utils/search.test.ts` (17 tests) directly to `npm test`.
- **URL Extraction DNS Pinning, Readability & Explicit Grounding (`server.ts`, `src/components/IntakePanel.tsx`, `src/components/HomeDashboard.tsx`)**:
  - Replaced `assertSafePublicUrl` + `fetch()` with `resolveSafePublicIp` (failing closed with HTTP `400` on DNS lookup errors, disallowed `ALLOWED_FETCH_PORTS`, credentialed URLs, or non-public IPv4/IPv6 ranges) paired with `requestWithPinnedIp` (custom Node `http`/`https` lookup callback pinning the verified IP address while preserving SNI/TLS validation, manual redirect hop checks up to 3 hops, `422` content-type checks, and a 2 MB response size cap).
  - In `v2.0.0`, added `@mozilla/readability` + `linkedom` HTML extraction inside `<source_text>` prompt isolation and removed silent Search Grounding fallbacks (requiring explicit `allowGrounded: true` consent and displaying grounded source disclosures).
- **Sync Validation, Optimistic Concurrency & Persistent Tombstones (`server.ts`, `src/types.ts`, `src/lib/api.ts`, `src/lib/db.ts`, `src/context/AppContext.tsx`)**:
  - Added per-user async write serialization (`withUserSyncLock`) around `DATA_DIR/sync_<username>.json` writes; in `v2.0.0`, replaced `isValidSyncPayload` with strict Zod schemas (`SyncDataSchema`, `SyncSaveRequestSchema`, `SyncEnvelopeSchema`) and `{ rev, updatedAt, data }` optimistic locking (`baseRev` / `409 SYNC_CONFLICT`).
  - Updated `ApiService.getBackupData()` to distinguish `"ok" | "empty" | "unauthorized" | "unavailable"` so unavailable reads never overwrite server backups, and restricted `buildAudioDataUrl()` overrides to `audio/*` MIME types.
  - Persisted IndexedDB-backed deletion tombstones (`deletedArticles`, `deletedPlaylists`, expanded in `v2.0.0` to **90-day / 1,000-item retention**) alongside timestamped `updatedAt`/`lastPlayed` last-write-wins merges, `syncRev` persistence, and multi-account IndexedDB isolation on sign-in switches.

## Verification Results (`v2.0.0`)

- **`npm run lint` (`tsc --noEmit`)**: Verified with 0 errors.
- **`npm test`**: Verified (`src/utils/search.test.ts` 17/17 tests + `scripts/sit_verify.ts` Express SIT suite covering `401` AI/auth gating, `baseRev`/`409 SYNC_CONFLICT` sync round-trips, `/healthz`, `INVALID_VOICE`, and SSRF blocking).
- **`npm run build` & `npm run check:secrets`**: Verified clean production build (`dist/`, `dist/server.cjs`) with 0 leaked secret/env findings.
