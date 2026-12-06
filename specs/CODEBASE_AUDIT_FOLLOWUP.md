# Codebase Audit Follow-Up

## Scope and Status

This document originally tracked follow-up items from the snapshot at commit `392e6cfc5375ba60646d204a4432fa15e091dcd2`. All listed items have now been implemented and verified in release `v1.9.4` (tracked under `DEF-26` through `DEF-38` in `specs/SYSTEM_SPEC.md`, `specs/IMPLEMENTATION_PLAN.md`, and `specs/VALIDATION_CHECKLIST.md`).

## Summary of Completed Changes

- **Search Unit Tests & Tokenization (`src/utils/search.ts`, `src/utils/search.test.ts`)**:
  - Updated `tokenize()` to strip leading/trailing punctuation (`!?;:"'()[]{}`), matching `src/utils/search.test.ts` expectations cleanly.
  - Added `src/utils/search.test.ts` (17 tests) directly to `npm test`.
- **URL Extraction DNS Pinning & Redirect Safety (`server.ts`)**:
  - Replaced `assertSafePublicUrl` + `fetch()` with `resolveSafePublicIp` (failing closed with HTTP `400` on DNS lookup errors or non-public IPv4/IPv6 ranges) paired with `requestWithPinnedIp` (custom Node `http`/`https` lookup callback pinning the verified IP address while preserving SNI/TLS validation, manual redirect hop checks up to 3 hops, and a 2 MB response size cap).
- **Sync Validation, Concurrency Locking & Persistent Tombstones (`server.ts`, `src/types.ts`, `src/lib/api.ts`, `src/lib/db.ts`, `src/context/AppContext.tsx`)**:
  - Added per-user async write serialization (`withUserSyncLock`) around `data/sync_<username>.json` writes and strengthened `isValidSyncPayload` item-level validation on `/api/sync/save`.
  - Added runtime schema checks in `ApiService.getBackupData()` and restricted `buildAudioDataUrl()` explicit overrides to `audio/*` MIME types.
  - Added IndexedDB-backed deletion tombstones (`deletedArticles`, `deletedPlaylists` with 30-day / 500-item retention) alongside timestamped `updatedAt`/`lastPlayed` last-write-wins merges and multi-account IndexedDB isolation on sign-in switches.

## Verification Results (v1.9.4)

- **`npm test`**: Passed (`src/utils/search.test.ts` 17/17 tests + `scripts/sit_verify.ts` unit and Express SIT tests, including malformed sync item rejection, MIME allowlist checks, and unresolvable/private URL blocking).
- **`npm run lint` (`tsc --noEmit`)**: Passed with 0 errors.
- **`npm run build` (`tsc --noEmit && vite build && esbuild server.ts ...`)**: Passed with 0 errors.
