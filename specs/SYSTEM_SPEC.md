# SYSTEM_SPEC.md - CommuteBrief System Specification

## 1. Purpose

**CommuteBrief (CommuteNews)** is a full-stack, audio-first single-page web application (SPA) designed to optimize daily commutes. It accepts pasted text articles or web news URLs, converts them into concise, structured summaries using server-side Gemini AI models, synthesizes natural-sounding audio briefings using AI voice models or browser-native Text-to-Speech (TTS) fallbacks, and provides **cross-device synchronization** for playlists and user briefs powered by HMAC-SHA256 v1 session token authentication (with server-side `tokenVersion` revocation), optimistic-locking sync endpoints (`/api/sync`), a `StorageBackend` persistence layer (`DATA_DIR`), and client-side IndexedDB persistence.

---

## 2. Scope

### In-Scope Capabilities

1. **Article, Link & Live Search Intake**:
   - URL extraction (`@mozilla/readability` + `linkedom` HTML parsing inside `<source_text>` prompt isolation) and text summarization via authenticated Express `/api/articles/extract` and `/api/articles/summarize` proxy routes (`ALLOW_ANON_AI=false` by default).
   - Direct URL extraction fails closed on fetch errors (`502 FETCH_FAILED`) and only falls back to Google Search Grounding when the user explicitly opts in (`allowGrounded: true`), clearly disclosing grounded results in the feed.
   - Real-time Gemini Search Grounding via Express `/api/articles/search-news` proxy route, allowing users to search real-time news articles or topics before generating audio summaries.
   - Grounded web sources / citations extraction, persistence (`Article.sources`), and safe `http:`/`https:` link display across `IntakePanel` and `HomeDashboard`.
   - Voice profile customization (Zephyr, Kore, Charon, Puck, Fenrir) with live audition preview capabilities.
2. **Audio Synthesis & Playback**:
   - Server-side TTS synthesis via Gemini / `@google/genai` API (`/api/articles/tts`, authenticated by default, validating allowed voices, speed bounds `0.5–2.0`, 5,000-char limit, and binary audio headers).
   - Browser-native `window.speechSynthesis` graceful fallback when offline or when API limits/errors occur.
   - Custom audio player controls: Play/Pause, Seek Bar, Volume, Skip Next/Previous, Sleep Timer, and Speed Control (`0.5x` to `2.0x` with quick presets).
3. **Queue & Playlist Management**:
   - Interactive playlist creation, track reordering (HTML5 drag-and-drop), track additions, and removal.
   - Up-next queue playback sequence with automatic track progression upon completion.
4. **Search & Category Filtering**:
   - Tokenized fuzzy search utility (`src/utils/search.ts`) filtering articles across titles, summaries, authors, categories, tags, and saved/downloaded states in `HomeDashboard` and `PlaylistPanel`.
5. **Persistence & Offline Support**:
   - Client-side IndexedDB persistence (`src/lib/db.ts`) for local audio caching, articles, playlists, listening history, voice preferences, sync revision (`syncRev`), deletion tombstones, and audio progress tracking.
   - Offline detection and seamless state fallback.
6. **Cross-Device Synchronization & Account Security (Express API)**:
   - Server-side cross-device sync across devices for user briefs (`Article[]`), custom playlists (`Playlist[]`), and user preferences (`UserPreferences`) via `/api/sync/save` and `/api/sync/get` using optimistic concurrency (`baseRev` / `409 SYNC_CONFLICT`).
   - HMAC-SHA256 v1 session token authentication (`/api/auth/register`, `/api/auth/login`, `/api/auth/change-password`, `/api/auth/logout-all`, `DELETE /api/auth/account`) with PBKDF2-SHA256 (600,000 iterations) and `tokenVersion` revocation.
   - Offline-first architecture where local IndexedDB operations sync to Express `StorageBackend` file storage (`DATA_DIR/sync_{username}.json`) upon network reconnection, with `GET /healthz` storage readiness checks.
7. **Haptic Feedback**:
   - Hardware/browser `navigator.vibrate` haptic pulses for tab switches, playback actions, track skips, speed changes, and track completion.
8. **Desktop Keyboard Shortcuts**:
   - Global keyboard navigation and audio playback controls (`Space` play/pause, `N` next track, `P` previous track, `J`/`K` tab switching, `?` shortcuts help dialog, `Escape` dialog dismissal) scoped cleanly away from editable inputs, interactive buttons/controls, and blocking modals.

---

## 3. Server Sync Architecture & Persistence Spec

### 3.1 Data Hierarchy & Sync Schema (`SyncData` & `SyncFileEnvelope`)

Data is stored server-side under `DATA_DIR/sync_{username}.json` as a versioned `SyncFileEnvelope` (`{ rev, updatedAt, data }`, with legacy un-enveloped file compatibility upgraded on the next save) and communicated via JSON payloads over `/api/sync/save` and `/api/sync/get`:

#### Entity: `Article` (`UserBrief`)

- **Properties**:
  - `id` (`string`, required): Unique identifier (`crypto.randomUUID()`).
  - `title` (`string`, required): Title of the article or news brief.
  - `author` (`string`, optional): Author attribution.
  - `summary` (`string`, required): Gemini-generated concise summary text.
  - `originalText` (`string`, optional): Extracted or pasted raw article text.
  - `url` (`string`, optional): Original source website URL (`http:`/`https:`).
  - `source` (`string`, optional): Extraction provenance (`"fetched"` | `"grounded"`).
  - `sources` (`array` of `{ title: string; url: string }`, optional): Grounded web citations associated with `"grounded"` summaries.
  - `category` (`string`, required): News category (e.g. Technology, Science & Environment, Personal Feed).
  - `tags` (`array` of `string`): Topic search tags.
  - `duration` (`number`, optional): Audio duration in seconds.
  - `voiceName` (`string`, required): Selected TTS voice profile (Zephyr, Kore, Charon, Puck, Fenrir).
  - `createdAt` (`string`, required): ISO creation timestamp.
  - `updatedAt` (`string`, optional): ISO last-updated timestamp used for bi-directional sync reconciliation.
  - `isSaved` (`boolean`, required): Bookmarked status flag.
  - `isDownloaded` (`boolean`, required): Local IndexedDB audio cache flag.
  - `playCount` (`number`, required): Number of times played.

#### Entity: `Playlist` (`UserPlaylist`)

- **Properties**:
  - `id` (`string`, required): Unique playlist identifier (`crypto.randomUUID()`).
  - `name` (`string`, required): User-defined playlist title.
  - `description` (`string`, optional): Optional playlist overview.
  - `articleIds` (`array` of `string`): Ordered list of `Article` IDs in the playlist.
  - `tags` (`array` of `string`, optional): Optional playlist tags.
  - `createdAt` (`string`, required): ISO creation timestamp.
  - `updatedAt` (`string`, optional): ISO last-updated timestamp used for bi-directional sync reconciliation.

#### Entity: `PlaybackProgress`

- **Properties**:
  - `articleId` (`string`, required): Identifier of the associated `Article`.
  - `position` (`number`, required): Playback position in seconds.
  - `duration` (`number`, required): Total audio duration in seconds.
  - `completed` (`boolean`, required): Completion flag.
  - `lastPlayed` (`string`, required): ISO timestamp used for last-write-wins progress merging.

#### Entity: `TombstoneRecord`

- **Properties**:
  - `id` (`string`, required): Identifier of the deleted `Article` or `Playlist`.
  - `deletedAt` (`string`, required): ISO deletion timestamp (both client and server `pruneSyncTombstones` retain entries up to **90 days / max 1,000 entries** newest-first; server Zod schema permits up to 5,000 incoming entries prior to pruning).

#### Entity: `UserPreferences` (`UserSettings`)

- **Properties**:
  - `voiceName` (`string`, required): Selected voice profile ID (`Zephyr`, `Kore`, `Charon`, `Puck`, `Fenrir`).
  - `playbackSpeed` (`number`, required): Preferred speed factor (`0.5` to `2.0` in UI; server schema accepts `0.25` to `4`).
  - `summaryLength` (`string`, required): Desired summary depth (`short`, `medium`, `detailed`).
  - `summaryTone` (`string`, required): Desired summary style (`professional`, `engaging`, `concise`).
  - `theme` (`string`, required): UI theme selection (`dark`, `light`).

#### Payload Contracts: `SyncData`, `SyncSaveRequest`, `SyncFileEnvelope`

- **`SyncData`**: `articles` (`Article[]`), `playlists` (`Playlist[]`), `progress` (`PlaybackProgress[]`), `preferences` (`UserPreferences`), `queue` (`string[]`), optional `deletedArticles` (`TombstoneRecord[]`), and optional `deletedPlaylists` (`TombstoneRecord[]`).
- **`SyncSaveRequest`** (`POST /api/sync/save`): `{ baseRev: number, data: SyncData }`. Returns `{ success: true, rev: number, updatedAt: string, timestamp: number }`, or `409 SYNC_CONFLICT` with `{ error, code: "SYNC_CONFLICT", serverRev: number, snapshot: SyncData | null }`.
- **`SyncGetResponse`** (`GET /api/sync/get`): `{ rev: number, updatedAt: string, data: SyncData }` or `{ empty: true, rev: 0 }`.

---

### 3.2 Security & Authorization Model

The Express server enforces HMAC-SHA256 v1 session token authorization, Helmet security headers, Zod schema validation, SSRF defense, and rate/quota controls:

1. **User Authorization & Revocation**: Protected routes (`/api/sync/*`, `/api/auth/change-password`, `/api/auth/logout-all`, `DELETE /api/auth/account`, and `/api/articles/*` unless `ALLOW_ANON_AI=true`) require `Authorization: Bearer <token>` containing HMAC-SHA256 v1 tokens (`{sub, iat, exp, tv, v:1}`) signed with `TOKEN_SECRET` (minimum 32 characters; strictly required unless `NODE_ENV` is `development` or `test`, where a per-process cryptographic fallback is generated) and verified with `crypto.timingSafeEqual`. Server-side `tokenVersion` (`tv`) validation invalidates prior tokens immediately upon password rotation, logout-all, or account deletion, returning HTTP `401` (`AUTH_REQUIRED`, `INVALID_TOKEN`, or `TOKEN_REVOKED`) with `WWW-Authenticate: Bearer`. Session tokens remain strictly in client memory state.
2. **Credential Storage & Registration Caps**: Passwords are hashed with PBKDF2-SHA256 at 600,000 iterations (64-byte derived key, semaphore-bounded concurrency; legacy 100k-iteration records transparently upgrade on login) with dummy-hash timing equalization for unknown/oversized usernames. Registration enforces `MAX_USERS` (default `5000`), username regex `/^[a-z0-9_-]{3,32}$/`, and reserved prototype-pollution exclusions (`__proto__`, `constructor`, `prototype`).
3. **Path Confinement & Storage Locking**: Explicit path separator confinement (`DATA_DIR + path.sep`) prevents path traversal attacks when referencing `DATA_DIR/sync_{username}.json`. `FileStorageBackend` enforces durable temp-file atomic writes, startup orphaned `.tmp` sweeps, `withUsersLock`, and per-user `withUserSyncLock` serialization. *(Single-node limitation: local file locks serialize within one Node process; multi-instance horizontal scaling requires a shared external `StorageBackend`.)*
4. **HTTP Headers, Rate Limits & Quota Boundaries**: `helmet` enforces security headers and strict CSP in non-development modes; `/api` responses set `Cache-Control: no-store` and `X-Request-Id`; `TRUST_PROXY` defaults to `0` (opt-in proxy trust); bounded-LRU sliding-window limiters (`global`, `auth-register`, `auth-login`, `auth-action`, `sync`, `ai-ip`, `ai-user-min`/`ai-user-day`, and anonymous `ai-anon-*` if enabled) prevent abuse; logs redact usernames and IPs unless `LOG_PII=true`.
5. **Payload, AI & Network Boundaries**: Zod schemas validate sync payloads (`SyncSaveRequestSchema`, `SyncDataSchema`, `SyncEnvelopeSchema`) and structured AI JSON responses (`ExtractAiOutputSchema`, `SummarizeAiOutputSchema`, `SearchNewsAiOutputSchema`); `POST /api/sync/save` prunes deleted tombstones via `pruneSyncTombstones` (90-day TTL / max 1,000 entries newest-first). `/api/articles/tts` enforces voice allowlist (`400 INVALID_VOICE`), speed bounds (`0.5–2.0`), 5,000-char limit, and binary audio header verification (`RIFF/WAVE`, `ID3`/MP3 frame sync, `OggS`, or PCM, failing with `502 MODEL_OUTPUT_INVALID`). Client `ApiService.getBackupData()` returns `"ok" | "empty" | "unauthorized" | "unavailable"` so unavailable reads never overwrite server data, and `buildAudioDataUrl` restricts MIME overrides to `audio/*`. URL extraction enforces `ALLOWED_FETCH_PORTS` (`80,443`), blocks embedded URL credentials (`INVALID_URL_CREDENTIALS`), fails closed on DNS/private IPv4/IPv6 ranges, pins resolved public IPs, enforces `422 UNSUPPORTED_CONTENT_TYPE`, extracts clean text via `@mozilla/readability` + `linkedom` with validated `finalUrl` (`documentURI`/`baseURI`) context, isolates untrusted text inside `<source_text>` tags, and invokes Gemini with `sanitizeThinkingLevelForModel`-validated `GEMINI_THINKING_LEVEL` and `withGeminiRetry`.
6. **Local IndexedDB Security & Account Isolation**: Local client data is scoped within browser IndexedDB (`CommuteNewsDB`), session tokens are never stored in `localStorage`, and switching signed-in accounts clears the prior owner's local library (`clearLibraryData()` + `clearAllCachedAudioElements()`) before loading the active user's cloud backup.

---

### 3.3 Synchronization Logic & Conflict Resolution

1. **Offline-First Local Writes**: Client mutations update in-memory refs immediately and write to local IndexedDB (`src/lib/db.ts`), including persisted `syncRev` and tombstones, for zero-latency UI reactivity.
2. **Optimistic-Locking Bi-Directional Sync**:
   - `syncWithServer()` fetches the latest snapshot via `ApiService.getBackupData(token)`. If `remote.status` is `"unauthorized"` (clears session) or `"unavailable"` (leaves local state untouched without overwriting server data), sync aborts safely.
   - Merged data is saved via `ApiService.backupData(token, baseRev, payload)` using local `syncRev`. On `409 SYNC_CONFLICT`, the client merges against the returned `{ serverRev, snapshot }`, updates local revision tracking, and retries once cleanly.
3. **Conflict Resolution Strategy**: Last-write-wins timestamp merging (`updatedAt ?? createdAt` for articles/playlists, `lastPlayed` for playback progress) paired with persistent IndexedDB deletion tombstones (`deletedArticles`, `deletedPlaylists`, client-pruned after **90 days / max 1,000 entries**) and `localPrefsDirtyRef` prevents deleted records from resurrecting across reloads or local edits from being overwritten.
4. **Audio Binary Handling**: Raw synthesized audio buffers or base64 strings are stored locally in IndexedDB, preserving per-device `isDownloaded` flags accurately.

---

### 3.4 Tokenized Search & Relevance Scoring Spec

The search engine features a high-performance tokenized fuzzy search implementation located in `src/utils/search.ts` to query briefings in real time.

1. **Punctuation Stripping & Tokenization**:
   - Query strings and article attributes are converted to lowercase.
   - Accents are normalized and stripped using NFD Unicode decomposition (`normalize("NFD")` followed by `replace(/[\u0300-\u036f]/g, "")`).
   - Common punctuation symbols (`!?;:"'()[]{}`) are stripped to keep core words clean.
   - Strings are split on word boundaries including spaces, hyphens, underscores, slashes, commas, and dots. Empty tokens are discarded.
2. **Weighted Relevance Scoring**:
   For each token in the search query, matching weights are aggregated:
   - **Title Matches**: Exact match = `10` points | Partial match = `4` points.
   - **Category Matches**: Exact match = `8` points | Partial match = `3` points.
   - **Tag Matches**: Exact match = `6` points | Partial match = `2` points.
   - **Author Matches**: Exact match = `5` points | Partial match = `2` points.
   - **Summary Matches**: Exact match = `2` points | Partial match = `0.5` points.
3. **Multi-Term Match-All Bonus**:
   - When a multi-token query is searched (e.g. "quantum computing"), a **relevance bonus of `+15` points** is awarded if *all* query tokens find at least one match within the article.
4. **Sorting Logic**:
   - Matches are filtered based on selected categories ("All", "Saved", "Downloaded", or custom categories).
   - Results are sorted by **score (descending)**.
   - Items with identical match scores (or when search input is empty) are sorted by **creation date (`createdAt` timestamp) descending** to showcase fresh briefings first.

---

## 4. User Stories & Use Cases

### US-1: Article Intake & Briefing Generation

- **As a** daily commuter,
- **I want to** paste an article URL or text body,
- **So that** I can generate a concise audio brief for my commute.

### US-2: Personalized Voice Selection & Auditioning

- **As a** listener,
- **I want to** preview and select different AI narrator voice profiles (Calm, Energetic, Mellow, Crisp, Bold),
- **So that** my audio briefings match my preferred listening tone.

### US-3: Adaptive Audio Playback & Speed Controls

- **As a** user on the go,
- **I want to** adjust playback speed smoothly between 0.5x and 2.0x and use quick speed presets,
- **So that** I can listen at my ideal pacing.

### US-4: Playlist & Queue Organization

- **As a** power listener,
- **I want to** create custom playlists and reorder tracks via drag-and-drop,
- **So that** I can stream multiple briefs back-to-back during long rides.

### US-5: Fast Tokenized Search & Filtering

- **As a** user with a growing library of briefs,
- **I want to** quickly search through saved audio summaries in Home Dashboard and Playlist Panel,
- **So that** I can find specific topics instantly.

### US-6: Resilient Offline Playback & Speech Fallback

- **As a** commuter passing through low-connectivity areas,
- **I want** audio playback to continue seamlessly using local storage or browser Web Speech synthesis,
- **So that** my commute stream is never interrupted.

### US-7: Cross-Device Synchronization

- **As a** multi-device commuter (e.g. laptop at work, phone on train),
- **I want** my briefs, playlists, and user preferences to synchronize seamlessly via Express Sync endpoints,
- **So that** I can switch devices and access my saved audio content anywhere.

### US-8: Desktop Keyboard Navigation & Playback Shortcuts

- **As a** desktop listener,
- **I want** global keyboard shortcuts to control audio playback, switch navigation tabs, and inspect available keybindings,
- **So that** I can navigate and control CommuteBrief quickly without relying solely on pointer clicks.

---

## 5. Acceptance Criteria

| ID         | Category       | Acceptance Criteria                                                                                                                                                           |
| ---------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AC-1.1** | Intake         | Submitting valid text or URL invokes authenticated `/api/articles/extract` or `/api/articles/summarize` (`ALLOW_ANON_AI=false` by default) and returns a structured brief title and summary. |
| **AC-1.2** | Intake         | Missing/invalid URLs present clear error feedback without crashing; direct URL fetch failures return `502 FETCH_FAILED` and only use Search Grounding when the user explicitly triggers `allowGrounded: true` (badged `"grounded"` in the feed). |
| **AC-2.1** | Voice          | The Profile panel displays 5 distinct voice profiles (Zephyr, Kore, Charon, Puck, Fenrir) with tone descriptions.                                                             |
| **AC-2.2** | Voice          | Clicking the preview control invokes authenticated `/api/articles/tts`, which validates allowed voice names (`400 INVALID_VOICE`), speed bounds (`0.5–2.0`), and binary audio headers before playback. |
| **AC-3.1** | Playback       | The podcast player supports Play/Pause, Seek, Volume, 15s Skip Forward/Backward, and Sleep Timer.                                                                             |
| **AC-3.2** | Playback       | The speed slider allows smooth adjustments from `0.5x` to `2.0x` in `0.05x` steps, alongside quick preset buttons (`0.5x`, `1.0x`, `1.25x`, `1.5x`, `1.75x`, `2.0x`).         |
| **AC-4.1** | Playlist       | Users can create, rename, and delete custom playlists.                                                                                                                        |
| **AC-4.2** | Playlist       | Tracks inside a playlist can be reordered using HTML5 drag-and-drop handles.                                                                                                  |
| **AC-5.1** | Search         | The search input in `HomeDashboard` and `PlaylistPanel` filters articles in real-time across titles, categories, authors, summaries, and tags.                                |
| **AC-5.2** | Search         | Category filters include "All", "Saved", "Downloaded", and topic categories.                                                                                                  |
| **AC-6.1** | Fallback       | If the server TTS endpoint fails or the device is offline, playback automatically falls back to browser `window.speechSynthesis`.                                             |
| **AC-6.2** | Haptics        | Supported actions (tab changes, play/pause, track completion) trigger distinct haptic vibration patterns via `navigator.vibrate`.                                             |
| **AC-7.1** | Sync           | HMAC-SHA256 v1 session tokens (`tokenVersion`-checked) anchor user sync scope and protect `/api/sync/save` and `/api/sync/get` endpoints; invalid/revoked tokens return `401` with `WWW-Authenticate: Bearer`. |
| **AC-7.2** | Sync           | Creating, updating, or deleting briefs/playlists updates local IndexedDB (with 90-day / 1,000-entry tombstones) and syncs via `/api/sync/save` using `{ baseRev, data }` optimistic locking (`409 SYNC_CONFLICT` merge-and-retry). |
| **AC-7.3** | Sync           | User preferences and brief data synchronize across authenticated devices via `/api/sync/get` and `/api/sync/save`, while `"unavailable"` reads never overwrite server data. |
| **AC-7.4** | Sync           | Server authorization validates v1 Bearer tokens, username regex allowlists (`/^[a-z0-9_-]{3,32}$/`), and supports password rotation (`/api/auth/change-password`), session revocation (`/api/auth/logout-all`), and account deletion (`DELETE /api/auth/account`). |
| **AC-8.1** | Security       | Registration enforces username character allowlist (`/^[a-z0-9_-]{3,32}$/`) and prototype-pollution exclusions to eliminate path traversal and key-injection risks.         |
| **AC-8.2** | Security       | `TOKEN_SECRET` (32+ chars) is documented in `.env.example` and strictly required on startup unless `NODE_ENV` is `development` or `test`.                                    |
| **AC-8.3** | Security       | URL extraction (`/api/articles/extract`) enforces HTTP/HTTPS scheme, `ALLOWED_FETCH_PORTS`, no embedded URL credentials, DNS-pinned public IP checks, `422` content-type validation, and Readability + `<source_text>` prompt isolation. |
| **AC-8.4** | Data Integrity | Articles and playlists generate collision-resistant UUIDs (`crypto.randomUUID()`) to preserve IndexedDB key safety.                                                           |
| **AC-8.5** | Data Integrity | Diagnostic tests purge temporary progress records and test entries to prevent sync data pollution.                                                                           |
| **AC-8.6** | UX / Safety    | Permanent deletion of briefs and playlists requires user confirmation to prevent accidental loss.                                                                             |
| **AC-8.7** | Performance    | Search filtering precomputes relevance scores once per item rather than recomputing inside sorting comparators.                                                               |
| **AC-8.8** | Security / CI  | `helmet` enforces strict CSP in non-dev modes, `/api` responses emit `Cache-Control: no-store` and `X-Request-Id`, `GET /healthz` probes storage readiness, and `npm run check:secrets` detects zero secrets in `dist/`. |
| **AC-9.1** | Accessibility  | Global keyboard shortcuts trigger Play/Pause (`Space`), Next Track (`N`), Previous Track (`P`), Next/Previous Tab (`J`/`K`), and toggle the Shortcuts Help dialog (`?`, dismissed via `Escape`). |
| **AC-9.2** | Accessibility  | Keyboard shortcuts are suppressed when modifier keys (`Ctrl`/`Meta`/`Alt`) are held, key auto-repeat is active, focus is inside an editable element (`input`, `textarea`, `select`, `contenteditable`), or a modal dialog blocks background actions. |
| **AC-9.3** | Accessibility  | `Space` prevents default page scrolling only when handled globally and yields to native activation when focus rests on interactive buttons, links, sliders, or ARIA widgets. |

---

## 6. Non-Goals & Operational Assumptions

- **External RSS Feed Crawler**: Background automatic crawling of arbitrary third-party RSS feeds is out of scope.
- **Public Community Brief Sharing**: Public brief social feeds or uncontrolled cross-user data access are excluded; data access is strictly locked to the authenticated owner.
- **Binary Audio Storage in Sync Payload**: Raw audio blob binaries are NOT stored inside sync JSON payloads; audio streams and local audio files are cached in IndexedDB or Web Audio memory to keep sync payloads lightweight.
- **Multi-Node Horizontal Scaling Without Shared Store**: The default `FileStorageBackend` writes JSON files inside `DATA_DIR` with per-process async locks and assumes single-node deployment; multi-replica horizontal scaling requires implementing an external shared `StorageBackend`.

### `[NEEDS-CLARIFICATION]` Open Ambiguities

- **`[NEEDS-CLARIFICATION]` Repository License Mismatch**: Root `LICENSE` and `README.md` declare the project under the **MIT License**, whereas TypeScript source files carry `@license SPDX-License-Identifier: Apache-2.0` headers (and `package.json` omits a `"license"` field). Project maintainers should clarify whether `LICENSE` or source SPDX headers should be unified.
- **`[NEEDS-CLARIFICATION]` Canonical Package vs. Product Name**: `package.json` uses `"name": "commutenews"` and `metadata.json` uses `"name": "CommuteNews"`, whereas user-facing branding, `index.html`, and docs refer to **CommuteBrief** (or **CommuteBrief / CommuteNews**). Confirm whether package/metadata identifiers should remain `commutenews` / `CommuteNews` for compatibility or be aligned.

---

## 7. Bugs, Errors, and Defects Fixed

### 7.1 Backend, Server & API Security Defects

- **SSRF Defense Vulnerability Fix (DEF-1)**: Implemented strict HTTP/HTTPS protocol checks and blocked private RFC 1918/4193 IP ranges, loopback (`127.0.0.1`), and link-local addresses in `/api/articles/extract`.
- **Model Alignment & Deprecated API Removal (DEF-2)**: Updated `@google/genai` SDK (`^3.7.0`) and server models in `server.ts` to `gemini-4-hydrogen` (summarization, extraction, search grounding) and `gemini-3.8-flash-lite-tts` (`v1beta` `getTtsAI()` client for audio synthesis).
- **Server Port Isolation in Tests (DEF-3)**: Guarded `startServer()` in `server.ts` to prevent automatic port binding on port 3000 during test execution (`NODE_ENV === "test"`) and exported `createApp()`.
- **Production Secret Management (DEF-13)**: Configured mandatory startup secret check halting server execution if `TOKEN_SECRET` (<32 chars) is missing outside `development`/`test`.
- **Startup Environment Validation (DEF-14)**: Added startup validation for `GEMINI_API_KEY` presence and format warnings to fail fast before binding listeners.
- **API Rate Limiting Middleware (DEF-15)**: Implemented bounded-LRU sliding-window rate limiters (60 req/min global, 15 req/min AI IP route, plus per-user/day AI quotas and auth route limiters) returning HTTP 429 with `Retry-After` when thresholds are exceeded.
- **Input Length Bounds Enforcement (DEF-16)**: Added strict character limits across AI endpoints (`/api/articles/extract` url <= 2,000 chars, `/api/articles/summarize` text <= 20,000 chars, `/api/articles/search-news` query <= 200 chars, `/api/articles/tts` text <= 5,000 chars).
- **Structured Error Logging & Observability (DEF-17)**: Replaced raw `console.error` with a structured `logStructured` logger providing JSON timestamps, request IDs, paths, status codes, PII redaction (unless `LOG_PII=true`), and internal error masking on 5xx responses.
- **Auth Server Log Context & Generic Client Errors (DEF-18)**: Added server-side security warnings for invalid login attempts without leaking detailed error states or stack traces to clients.
- **JSON Parsing & Prompt Security**: Fixed markdown code block stripping and strict object parsing (`parseStrictJsonObject`) paired with Zod output validation.
- **Session Token & Auth Security**: Implemented v1 HMAC-SHA256 tokens (`AUTH_TOKEN_TTL_DAYS=7`), `tokenVersion` revocation, and sanitized 401 responses.

### 7.2 State Engine, Memory Leak & Sync Defects

- **Server Sync Data-Loss Bug (DEF-4)**: Resolved data overwrite bug in `syncWithServer` by eliminating premature local snapshotting and implementing atomic bi-directional merges between IndexedDB and Express `/api/sync` endpoints.
- **Article Deletion Memory Leak (DEF-5)**: Purged deleted articles from user playlists and cleared invalid HTML Audio objects in `audioElementsCache`.
- **Circular Dependency & Hoisting Fix (DEF-24)**: Refactored `AppContext.tsx` using `playArticleRef` mutable ref pattern to break circular dependency and function hoisting fragility between `togglePlayPause` and `playArticle`.
- **Stale Closure Race Conditions**: Converted `setPreferences` to a functional state updater to eliminate race conditions during rapid settings toggles.
- **Audio Speech Synthesis Fixes**: Fixed speech synthesis seeking, `playPrev` speech synth playback, and cleared sleep timer interval handles cleanly.
- **Error Banner Auto-Dismissal**: Added 6-second auto-dismissal (`clearPlaybackErrorLater`) for audio playback error banners.

### 7.3 Player, UI & Accessibility Defects

- **Audio Seek Slider Jitter (DEF-6)**: Isolated slider drag state (`isDragging`, `dragPos`) in `PodcastPlayer.tsx` to prevent position jitter and haptic spam during scrubbing.
- **15-Second Skip Offset Calculation (DEF-7)**: Fixed skip backward/forward calculations to evaluate relative to `activePos` rather than stale audio DOM timestamps.
- **Drag-and-Drop Filter Indexing Defect (DEF-8)**: Fixed playlist reordering when search filters are active by mapping filtered indices back to original array indices.
- **Firefox HTML5 Drag Bug (DEF-9)**: Added `e.dataTransfer.setData('text/plain', String(index))` in `QueuePanel.tsx` to ensure cross-browser drag support.
- **Invalid Tailwind Classes (DEF-10)**: Replaced non-existent Tailwind utility classes (`zinc-750`, `zinc-850`, `w-4.5`) with standard dark/light theme utilities across `HomeDashboard.tsx` and `ProfilePanel.tsx`.
- **Null Safety in Search (DEF-11)**: Added strict null and array guards to `tokenize`, `scoreArticle`, and `searchAndFilterArticles` in `src/utils/search.ts` to prevent `TypeError` exceptions.
- **Accessibility & Theme Contrast (DEF-12)**: Updated expanded player overlay for seamless light/dark mode contrast and added `aria-label`, `role="dialog"`, and `aria-current="page"` across player buttons and navigation.
- **Adaptive Light/Dark Surface Contrast (DEF-22)**: Refactored `IntakePanel.tsx` and `PlaylistPanel.tsx` with white card surfaces (`bg-white dark:bg-zinc-900`) and dark text (`text-zinc-900 dark:text-white`) in light mode for crisp legibility and high contrast.
- **Color Standard Enforcement (DEF-23)**: Removed prohibited purple/indigo accents from `PodcastPlayer.tsx` and `HomeDashboard.tsx`, aligning with primary `emerald` brand palette.
- **Strict Typing Hardening**: Replaced remaining `any` types in `IntakePanel.tsx` and `ProfilePanel.tsx` with explicit domain unions (`SummaryLength`, `SummaryTone`, `VoiceName`).

### 7.4 Audit Report Resolutions, Maintenance & Codebase Cleanup

- **HTML Title & OpenGraph Metadata (DEF-19)**: Replaced generic template title in `index.html` with `"CommuteBrief — Smart Commute Audio Briefings"` and complete OpenGraph meta tags.
- **Source Control Security (.gitignore) (DEF-20)**: Added `data/` and `*.db` to `.gitignore` to prevent secret or user database leaks in git commits.
- **Rate Limiter Memory Sweep (DEF-21)**: Added periodic 10-minute cleanup sweep in `server.ts` to purge expired IP entries from `rateLimitStore` and prevent memory growth.
- **Codebase Pruning & Unused Import Cleanup (DEF-25)**: Purged unused types (`SettingsKey`, `SettingsStoreShape`), unused `getStore`/`promisifyRequest` helpers in `src/lib/db.ts`, unused `SyncData` import in `AppContext.tsx`, unused `.app-shell` and `.glass-panel` CSS rules in `src/index.css`, unused state variables (`volume` in `PodcastPlayer`), and unused component imports.
- **Hardcoded Fallback Secret & Client Token Exposure Fix (DEF-26)**: Replaced the static fallback secret in `server.ts` with `crypto.randomBytes(32).toString("hex")` outside production, kept session tokens solely in client React state (removing `localStorage` persistence), and cleared legacy `user_profile` storage keys on startup.
- **Advanced SSRF & Redirect Hardening (DEF-27)**: Added bracketed IPv6, IPv4-mapped IPv6 (`::ffff:...`), ULA/link-local/multicast IPv6, CGNAT, DNS record resolution (`dns.lookup`), manual redirect hop re-validation, and `<script>`/`<style>`/`<noscript>` HTML stripping in `/api/articles/extract`.
- **Password Comparison Timing & Sync Atomicity (DEF-28)**: Added `crypto.timingSafeEqual` binary hash checks, 256-char password length cap, `withUsersLock` async mutex + atomic temp-file renames, and directory separator confinement (`baseDir + path.sep`).
- **Server Testability, Proxy Trust & API 404 Guard (DEF-29)**: Added configurable `TRUST_PROXY` (default `0`), JSON 404 catch-all for `/api/*`, `.unref()` on the rate-limit cleanup timer, and exported `createApp()` for SIT execution (`scripts/sit_verify.ts`).
- **Audio MIME Type Sniffing & Player Volume Wiring (DEF-30)**: Updated `/api/articles/tts` and `ApiService.generateTTS` to propagate actual audio MIME types (`buildAudioDataUrl` sniffing WAV/MP3 headers), and wired `PodcastPlayer` volume controls directly to `AppContext` (`playbackState.volume`, `setVolume`) for both `HTMLAudioElement` and `SpeechSynthesisUtterance`.
- **Bi-Directional Sync Conflict & Tombstone Integrity (DEF-31)**: Added `updatedAt` timestamps on mutations, immediately synchronized state refs (`articlesRef`, `playlistsRef`, `progressRef`, `preferencesRef`) prior to `scheduleSync()`, tracked tombstoned deletions (`deletedArticleIdsRef`, `deletedPlaylistIdsRef`) and `localPrefsDirtyRef`, merged playback `progress` by `lastPlayed`, and added atomic `playPlaylist()`.
- **Non-Blocking Confirmation Modals & Zero-Alert Compliance (DEF-32)**: Replaced browser `window.confirm` and `window.alert` dialogs in `HomeDashboard.tsx`, `PlaylistPanel.tsx`, and `ProfilePanel.tsx` with accessible in-app dialogs (`role="dialog"`) and dismissible inline error banners.
- **Full Theme Parity & Emerald Palette Standardization (DEF-33)**: Refactored `ProfilePanel.tsx` and remaining CSS variables in `src/index.css` from hardcoded dark/indigo classes to light/dark theme-aware Tailwind utilities centered on `emerald`.
- **UI Accessibility, Gesture Isolation & Timer Cleanups (DEF-34)**: Fixed mobile mini-player overlap (`bottom-[59px]`), fixed `<textarea rows={3}>`, resolved `QueuePanel.tsx` Framer Motion vs HTML5 drag conflicts and unstable keys, added slider `aria-label`s and menu outside-click/Escape dismissal, cleaned up unmount timeouts, and sanitized external citation URLs (`isSafeHttpUrl`).
- **Search Punctuation Tokenization & Test Runner Alignment (DEF-35)**: Stripped punctuation (`!?;:"'()[]{}`) cleanly in `tokenize()` (`src/utils/search.ts`) per Section 3.4 and wired `src/utils/search.test.ts` into `npm test`.
- **Playlist Order Preservation & Accessibility Controls (DEF-36)**: Preserved custom `articleIds` order in `PlaylistPanel.tsx` when no search query is active, converted playlist cards to semantic `<button>` elements, refined `PodcastPlayer` mini-bar semantics and overlay state cleanup, and fixed `QueuePanel` drag-state lockouts.
- **DNS-Pinned SSRF Defense, Sync Validation & Per-User Lock (DEF-37)**: Closed DNS lookup error fallback and DNS rebinding window in `/api/articles/extract` with verified pinned-IP requests and strict 400 error rejection; added per-user sync write locks, stricter server/client sync schema validation, and audio MIME allowlist checks.
- **Persistent Tombstones, Account Isolation & Playback Engine Fixes (DEF-38)**: Persisted deletion tombstones across sessions in IndexedDB + sync payloads, isolated local storage cleanly across user account switches, cleared active progress intervals/audio cache entries reliably, and added offset-aware `SpeechSynthesis` seeking and live speed restarts.

### 7.5 Release `v2.0.0` Security Hardening, Optimistic Sync & CI Remediation

- **AI Authentication & Quota Enforcement (DEF-39)**: Required Bearer auth on `/api/articles/*` by default (`ALLOW_ANON_AI=false`), enforced per-user/day AI quotas (`AI_USER_LIMIT_PER_MIN`, `AI_USER_LIMIT_PER_DAY`) and anonymous IP limits when enabled, and returned HTTP `401` with `WWW-Authenticate: Bearer`.
- **Password Hardening & Token Revocation (DEF-40)**: Upgraded PBKDF2-SHA256 to 600,000 iterations with transparent login migration, equalized timing on missing/oversized usernames, added `tokenVersion` checks, and implemented `/api/auth/change-password`, `/api/auth/logout-all`, and `DELETE /api/auth/account` (plus UI controls in `ProfilePanel`).
- **Optimistic Concurrency Sync & Unavailable Read Protection (DEF-41)**: Migrated sync persistence to `{ rev, updatedAt, data }` envelopes (`SyncEnvelopeSchema` / `SyncSaveRequestSchema`), enforced `baseRev` matching with `409 SYNC_CONFLICT` (`{ serverRev, snapshot }`) and client retry/merge, extended client tombstone retention to 90 days / 1,000 entries, and stopped `"unavailable"` reads from overwriting server snapshots.
- **Readability Extraction, Explicit Grounding Opt-In & Prompt Isolation (DEF-42)**: Added `@mozilla/readability` + `linkedom` HTML extraction, `ALLOWED_FETCH_PORTS`, credentialed URL blocking, `422 UNSUPPORTED_CONTENT_TYPE`, `<source_text>` prompt isolation, `ThinkingLevel.LOW` + `withGeminiRetry`, strict Zod AI output schemas, explicit `allowGrounded: true` consent on failed URL fetches, and `"grounded"` disclosure badges in `HomeDashboard`.
- **TTS & HTTP Header Hardening (DEF-43)**: Enforced strict voice allowlist (`400 INVALID_VOICE`), speed bounds (`0.5–2.0`), 5,000-char TTS limit, audio binary header verification (`502 MODEL_OUTPUT_INVALID`), `helmet` CSP, `Cache-Control: no-store`, `X-Request-Id`, `TRUST_PROXY=0` default, and `GET /healthz`.
- **Dependency Manifest & CI Pipeline Restoration (DEF-44)**: Added `helmet`, `zod`, `@mozilla/readability`, and `linkedom` to `package.json`, added `npm run check:secrets` (`scripts/check_bundle_secrets.ts`), remediated high/critical advisories, and configured `.github/workflows/ci.yml` including a clean-directory production smoke test.
- **Lockfile & Script Parity (DEF-45)**: Replaced leftover `bun.lock` with `package-lock.json` (`express@4.22.3` / `qs@6.16.2`, resolving the 2 earlier moderate `qs` advisories for `0` vulnerabilities across all severity levels), restored `engines.node >= 22`, and configured `cross-env` + recursive test globs in `package.json`.
- **Server AI Config, Readability URL Context & Tombstone Pruning (DEF-46)**: Added `sanitizeThinkingLevelForModel` (`MINIMAL` -> `LOW` on `gemini-4-*`; `XHIGH` clamped outside `gemini-4-neon`/`gemini-4-hydrogen`), injected validated `finalUrl` `documentURI`/`baseURI` into `linkedom` for `@mozilla/readability`, and applied `pruneSyncTombstones` (90-day TTL / 1,000-entry cap) on `POST /api/sync/save`.
- **Client Sync Revision, Tombstone Playback & Ref Fixes (DEF-47)**: Initialized `syncRevRef` from `localDB.getSyncRev()`, stopped active audio/SpeechSynthesis playback and evicted cached `<audio>` elements & queue entries when remote tombstones delete tracks, updated `progressRef.current` synchronously, reset `currentTime = 0` when replaying finished cached audio, and persisted grounded `sources` in `addGroundedArticle`.
- **Intake Auth/Fallback & Grounded Citations UI (DEF-48)**: Gated the `IntakePanel` `"Sign In"` prompt strictly on `401` responses, allowed grounded fallback when `ALLOW_ANON_AI=true`, passed grounded `sources` through `IntakePanel`, and rendered sanitized `http:`/`https:` citation links in `HomeDashboard`.
- **UI Accessibility, Branding & Template Hygiene (DEF-49)**: Refactored `ProfilePanel` voice cards to avoid nested buttons and added pending-request/validation/label guards, unified header/diagnostics branding on `CommuteBrief`, prevented background `Escape` handlers while `#shortcuts-dialog` is open, added explicit `type="button"` / `void` annotations, documented thinking levels in `.env.example`, and removed external template `og:image`/`twitter:image` tags from `index.html`.
- **Extended SIT & Edge-Case Coverage (DEF-50)**: Expanded `scripts/sit_verify.ts` to verify `sanitizeThinkingLevelForModel`, `pruneSyncTombstones` unit + `POST /api/sync/save` retention, `/api/auth/change-password`, `/api/auth/logout-all`, `DELETE /api/auth/account`, `ALLOW_ANON_AI=true` with anonymous `429` + `Retry-After` rate limiting, and `/healthz` `503` degraded storage responses.

---

## 8. Verification Protocol

1. **Type Safety**: Run `npm run lint` (`tsc --noEmit`) to confirm zero compilation or type errors.
2. **Unit & Server SIT Suite**: Run `npm test` (`cross-env NODE_ENV=test tsx --test "src/**/*.test.ts" "scripts/**/*.test.ts" && cross-env NODE_ENV=test tsx scripts/sit_verify.ts`) to verify search logic, MIME sniffing, keyboard shortcuts, thinking-level sanitization, tombstone pruning, auth/account lifecycle revocation, `401` token/AI guards, `ALLOW_ANON_AI=true` quotas, `baseRev`/`409 SYNC_CONFLICT` sync round-trips, `/healthz` (`200` and `503`), SSRF protections, and AI/TTS input bounds.
3. **Production Bundle & Secret Scan**: Run `npm run build` and `npm run check:secrets` to verify Vite + esbuild (`dist/server.cjs`) output and zero leaked secrets/env identifiers in client assets.
4. **Dependency Audit & Production Smoke Check**: Run `npm audit` and `npm audit --omit=dev` against `package-lock.json` (`0` vulnerabilities across all severity levels: `0` critical, `0` high, `0` moderate, `0` low), and verify `dist/server.cjs` in a clean production-only directory refuses to boot without `TOKEN_SECRET` in production and serves `/healthz` (`{"status":"ok","storage":"ok"}`) + SPA HTML once configured.
