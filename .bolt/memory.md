# Project memory

## Product intent & audience

- **CommuteBrief** (package `commutenews` / metadata `CommuteNews`) is a Vite 6 + React 19 full-stack audio-first reading SPA backed by an Express 4 server (`server.ts`) on port `3000`.
- Server capabilities: user registration/login/password-change/logout-all/account-deletion (`/api/auth/*`), SSRF-hardened URL extraction (`@mozilla/readability` + `linkedom`), Gemini text summarization & Search Grounding (`@google/genai`), TTS generation, optimistic-locking cross-device sync (`/api/sync/*`), and storage readiness (`GET /healthz`).
- Target audience: daily commuters and audio listeners building offline-capable briefing queues from articles, pasted notes, and live news searches.

## Brand personality & voice

- Practical, calm, editorial audio companion (`CommuteBrief`) using five narrator profiles (`Zephyr`, `Kore`, `Charon`, `Puck`, `Fenrir`).

## Visual design & UX direction

- Light and dark theme parity driven by `.dark` class + CSS custom properties in `src/index.css` with `emerald` primary accents, responsive mobile bottom navigation + desktop sidebar, persistent/expandable `PodcastPlayer`, accessible `role="dialog"` modals, and global keyboard shortcuts (`Space`, `N`, `P`, `J`, `K`, `?`, `Escape`).

## Decisions, constraints & rationale

- Server stack: Express 4 with `helmet` (CSP & security headers), `zod` (schema validation), `@mozilla/readability` + `linkedom` (HTML extraction with validated `documentURI`/`baseURI` + `<source_text>` isolation), `sanitizeThinkingLevelForModel`, PBKDF2-SHA256 (600k iterations), HMAC-SHA256 v1 tokens (`tokenVersion` revocation), and `FileStorageBackend` under `DATA_DIR` (single-node).
- Sync flow: client IndexedDB (`CommuteNewsDB`) stores articles, playlists, progress, `syncRev`, and 90-day / 1,000-entry tombstones; server stores `{ rev, updatedAt, data }` envelopes, enforces `pruneSyncTombstones` on save, and rejects stale writes with `409 SYNC_CONFLICT` for client merge-and-retry.
- Verification workflow: `npm run lint` → `npm test` (17 `src/utils/search.test.ts` unit tests + expanded `scripts/sit_verify.ts` SIT suite) → `npm run build` → `npm run check:secrets` → `npm audit --audit-level=high` (`package-lock.json`) → clean-directory production smoke check.

## Open questions & ambiguities

- **`[NEEDS-CLARIFICATION]`**: Root `LICENSE` and `README.md` declare MIT License, whereas TypeScript/JS code files carry `SPDX-License-Identifier: Apache-2.0` headers (`package.json` has no `license` field).
- **`[NEEDS-CLARIFICATION]`**: Canonical package/metadata identifier (`commutenews` / `CommuteNews`) vs. user-facing product name (`CommuteBrief`).