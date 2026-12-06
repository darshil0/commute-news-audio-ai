# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Hardcoded Session Signing Fallback | `server.ts` | 42 | When `TOKEN_SECRET` was omitted in non-production environments, the server signed session tokens with a known static string (`"dev-only-change-me"`). | High | Fixed | Replaced the static fallback with a cryptographically random 32-byte per-process secret via `crypto.randomBytes(32).toString("hex")` while continuing to fail startup in production if unset. |
| Session Token Storage in Browser Storage | `src/context/AppContext.tsx` | 373 | Signed session tokens were stored in `localStorage`, leaving them exposed to any script running in the page context. | High | Fixed | Kept session tokens strictly in React memory state and cleared legacy `user_profile` entries from `localStorage` on app initialization. |
| Incomplete Server-Side URL Fetch Guards | `server.ts` | 122 | IPv4-mapped IPv6 addresses (`::ffff:127.0.0.1`), bracketed IPv6 hosts (`[::1]`), CGNAT space (`100.64.0.0/10`), cloud metadata domains (`metadata.google.internal`), DNS-rebound domains, and HTTP redirects could bypass initial host string checks. | High | Fixed | Added IPv6/IPv4-mapped normalization, DNS resolution verification via `dns.lookup(..., { all: true })`, manual redirect handling re-checking each hop up to 3 redirects, and HTML `<script>`/`<style>`/`<noscript>` stripping before processing. |
| Path Prefix Check on Sync Files | `server.ts` | 486 | Sync file confinement checked `.startsWith(DATA_DIR)` without a trailing path separator, which could match sibling directories sharing the same prefix. | Medium | Fixed | Resolved `DATA_DIR` and verified `resolved.startsWith(baseDir + path.sep)` alongside strict username allowlist matching. |
| Non-Constant-Time Password Comparison & Unbounded Password Hashing | `server.ts` | 458 | Password hashes were compared with standard string equality (`!==`), and overly long password strings were passed directly to PBKDF2. | Medium | Fixed | Added `verifyPasswordHash` using `crypto.timingSafeEqual` on derived binary buffers and enforced a 256-character password ceiling across registration and login. |
| Missing Sync Payload Validation & File Race Conditions | `server.ts` | 327 | Concurrent registrations could overwrite `users.json` via read-modify-write races, sync writes were non-atomic, and `/api/sync/save` did not validate payload structure. | Medium | Fixed | Added an async write mutex (`withUsersLock`), atomic temporary-file + rename writes for both `users.json` and `sync_<username>.json`, and `isValidSyncPayload` structural checks. |
| Unsanitized Grounded External Links | `src/components/IntakePanel.tsx` | 22 | External source URLs returned by search grounding were bound directly to `<a href>` without checking the protocol on the client. | Low | Fixed | Added `isSafeHttpUrl` validation requiring `http:` or `https:` before rendering clickable source links. |
| Dependency Vulnerability Advisories | `package.json` | 16 | Outdated `@google/genai`, `express`, and `vite` versions triggered known advisories and lacked required speech model API support. | Medium | Fixed | Upgraded `@google/genai` to `^3.7.0`, `express` to `4`, and `vite` to `6`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` | `GEMINI_API_KEY` and `TOKEN_SECRET` stay strictly on the server via `process.env` and are never exposed to client code. |
| Sync Authorization | `server.ts` | `authenticateToken` verifies HMAC-signed Bearer tokens and token expiry on every `/api/sync/get` and `/api/sync/save` request. |
| API Route Isolation & Error Handling | `server.ts` | `app.use("/api/*", ...)` returns structured JSON `404` responses, disables `x-powered-by`, trusts 1 proxy hop for accurate per-IP rate limiting, and masks internal stack traces. |
| Client-Side Data Handling | `src/components/*` | React JSX rendering avoids raw HTML injection and avoids `window.alert`, `window.confirm`, and `window.open`. |

---

## PoC Verification

### 1. Server-Side URL Fetch Bypass via Bracketed IPv6 and IPv4-Mapped Addresses

#### Summary
| Field | Value |
|---|---|
| Issue Type | Server-Side URL Fetch Bypass |
| Impact | High |
| Affected File | `server.ts:122-246` |
| Test Scenario | `POST /api/articles/extract` with `url` set to `http://[::1]:3000/api/sync/get`, `http://[::ffff:127.0.0.1]/`, `http://169.254.169.254/latest/meta-data/`, and `http://metadata.google.internal/computeMetadata/v1/` |

#### How It Was Fixed
The URL validation helpers now normalize bracketed IPv6 hostnames, convert IPv4-mapped IPv6 addresses into dotted-quad IPv4 form before range checks, resolve domain DNS records before connecting, and validate every HTTP redirect target manually instead of following redirects automatically.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload arrives at `POST /api/articles/extract` (`server.ts:643`) and parses `new URL(url.trim())` | Parsed URL passed to `assertSafePublicUrl(parsedUrl)` |
| 2 | `assertSafePublicUrl` passes `targetUrl.hostname` into `isPrivateOrInternalIp` (`server.ts:122`) | Brackets `[` `]` are stripped; `::ffff:127.0.0.1` maps to `127.0.0.1`; `metadata.google.internal`, loopback, and link-local addresses match blocked ranges |
| 3 | `assertSafePublicUrl` throws an error with `statusCode: 400`, caught by `asyncHandler` (`server.ts:427`) and handled by the error middleware (`server.ts:1026`) | Request is rejected with HTTP `400` (`Access to internal or private addresses is forbidden.`), confirmed in `scripts/sit_verify.ts` |

#### Conclusion
**Fix Verified** - Internal loopback, IPv6, IPv4-mapped, cloud metadata, and private network addresses are blocked prior to any outbound fetch or redirect hop.

---

### 2. Username Path Traversal & Unvalidated Sync File Access

#### Summary
| Field | Value |
|---|---|
| Issue Type | Path Confinement & Access Control |
| Impact | High |
| Affected File | `server.ts:486-492`, `516-527`, `594-640` |
| Test Scenario | `POST /api/auth/register` with `username: "../evil"` and unauthenticated / tampered requests to `GET /api/sync/get` |

#### How It Was Fixed
Registration rejects usernames not matching `/^[a-z0-9_-]{3,32}$/`, sync routes resolve `DATA_DIR` explicitly and require the resolved file path to start with `baseDir + path.sep`, and every sync request requires a valid HMAC-signed session token verified with `crypto.timingSafeEqual`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/register` receives `username: "../evil"` (`server.ts:504`) | `USERNAME_REGEX.test("../evil")` fails at line `518`, returning HTTP `400` |
| 2 | Sync endpoints run `authenticateToken` (`server.ts:435`) then `resolveUserSyncPath(req.username)` (`server.ts:486`) | Missing token returns `401`; tampered token fails constant-time signature verification and returns `403`; path traversal outside `DATA_DIR + path.sep` is blocked |
| 3 | Validated `POST /api/sync/save` runs `isValidSyncPayload(req.body)` and writes via temp file + `fs.rename` (`server.ts:607-615`) | Invalid payloads return `400`; valid payloads update atomically, confirmed in `scripts/sit_verify.ts` |

#### Conclusion
**Fix Verified** - User registration, authentication, and sync storage enforce strict username allowlists, directory separator path checks, and constant-time signature verification.

---

### 3. Predictable Default Signing Secret & Browser Token Persistence

#### Summary
| Field | Value |
|---|---|
| Issue Type | Weak Session Signing Fallback & Exposed Token Storage |
| Impact | High |
| Affected File | `server.ts:42-43`, `src/context/AppContext.tsx:372-375` |
| Test Scenario | Starting the server without `TOKEN_SECRET` set in non-production environments and signing in via the client UI |

#### How It Was Fixed
The server no longer uses a hardcoded fallback string (`"dev-only-change-me"`) when `TOKEN_SECRET` is omitted; instead it generates a cryptographically random 256-bit secret per process (`crypto.randomBytes(32).toString("hex")`) while still rejecting missing `TOKEN_SECRET` in production. On the client, session tokens are held exclusively in memory and legacy `localStorage` entries (`user_profile`) are cleared on startup.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Server initializes `TOKEN_SECRET` (`server.ts:42`) | Uses `process.env.TOKEN_SECRET` or generates a unique random 32-byte hex key |
| 2 | Client mounts `AppProvider` (`src/context/AppContext.tsx:373`) | Removes any leftover `"user_profile"` item from `localStorage` |
| 3 | User logs in via `loginUser` (`src/context/AppContext.tsx:509`) | Signed token is kept only in `userProfile` React state and cleared on logout |

#### Conclusion
**Fix Verified** - Forging tokens with a known default secret or reading stored credentials from `localStorage` is prevented.
