# Security & Verification Walkthrough (`v1.9.4`)

**Verification Suites Passed**: `npm test` (`src/utils/search.test.ts` 17/17 + `scripts/sit_verify.ts`), `npm run lint` (`tsc --noEmit`), `npm run build`

---

## Safeguards Implemented & Verified

| Area | Primary Files | What Was Resolved |
| --- | --- | --- |
| **Session Secret & Memory-Only Tokens** | `server.ts`, `src/context/AppContext.tsx` | Replaced static dev signing secret fallback with per-process `crypto.randomBytes(32).toString("hex")` (strictly requiring `TOKEN_SECRET` in production); kept session tokens strictly in React memory state and cleared legacy `localStorage` keys on startup. |
| **Fail-Closed DNS & Pinned-IP URL Extraction** | `server.ts` | Replaced unpinned `fetch()` with `resolveSafePublicIp` (failing closed with HTTP `400` on DNS lookup failures, internal/loopback/CGNAT/ULA/IPv4-mapped ranges, or metadata hosts) and `requestWithPinnedIp` (custom Node `http`/`https` lookup callback pinning the verified IP, checking up to 3 redirect hops, and capping response size at 2 MB). |
| **Username Allowlist, Path Confinement & Password Timing** | `server.ts`, `src/components/ProfilePanel.tsx` | Enforced `/^[a-z0-9_-]{3,32}$/`, `DATA_DIR + path.sep` directory confinement, binary `crypto.timingSafeEqual` password verification, 256-char max password cap, and matching client-side signup constraints. |
| **Per-User Sync Write Locks & Runtime Validation** | `server.ts`, `src/lib/api.ts`, `src/types.ts` | Added `withUserSyncLock` async write serialization on user sync files alongside `withUsersLock`, strengthened item-level `isValidSyncPayload` checks, validated client `getBackupData()` responses, bounded `rateLimitStore`, and restricted `buildAudioDataUrl` overrides to `audio/*` MIME types. |
| **Persistent Tombstones & Account Isolation** | `src/lib/db.ts`, `src/context/AppContext.tsx` | Persisted article/playlist deletion tombstones in IndexedDB + sync payloads (pruned after 30 days / max 500 entries), paired with `updatedAt`/`lastPlayed` last-write-wins merges and automatic local library cleanup when switching signed-in accounts. |
| **Client Rendering & Audio Hygiene** | `src/components/*` | Validated grounded external URLs (`http:`/`https:`), evicted stale `HTMLAudioElement` cache entries and progress timers cleanly, preserved custom playlist order, and avoided browser `alert`/`confirm`/`open` popups. |

---

## Automated Verification Traces

### 1. URL Extraction Protection (`POST /api/articles/extract`)

1. Requests arrive at `POST /api/articles/extract` (`server.ts`) and parse URLs with `new URL(url.trim())`.
2. `resolveSafePublicIp` checks protocol (`http:` / `https:`), metadata hostnames, and normalized IPv4/IPv6 literal ranges, then executes `dns.lookup(..., { all: true })` and fails closed (`400`) if resolution fails or returns any non-public IP.
3. `requestWithPinnedIp` connects through Node `http`/`https` using a custom `lookup` callback pinned to the verified IP, re-runs `resolveSafePublicIp` on every manual redirect hop (max 3), and enforces a 2 MB download limit.
4. `scripts/sit_verify.ts` confirms HTTP `400` rejections for `file://`, `127.0.0.1`, `[::1]`, `[::ffff:127.0.0.1]`, `169.254.169.254`, `metadata.google.internal`, RFC 1918/CGNAT ranges, and unresolvable hostnames.

### 2. Auth Path Confinement, Schema Validation & Sync Round-Trip

1. `POST /api/auth/register` rejects traversal/invalid usernames (`../evil`) and out-of-bounds passwords (`< 8` or `> 256` chars) with HTTP `400`.
2. `GET /api/sync/get` and `POST /api/sync/save` reject missing tokens (`401`) and tampered tokens (`403`), reject malformed sync payloads (`400`, including invalid items inside arrays), and execute per-user locked atomic temp-file renames within `DATA_DIR + path.sep`.
3. `scripts/sit_verify.ts` verifies unit assertions (`buildAudioDataUrl` MIME filtering rejecting `text/html`) alongside full authenticated sync round-trips.
