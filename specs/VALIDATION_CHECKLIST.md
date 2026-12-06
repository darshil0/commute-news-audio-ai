# VALIDATION_CHECKLIST.md - SDD Verification Checklist

Use this checklist to validate code changes and ensure compliance with the Spec-Driven Development (SDD) standards before completing any work turn.

---

## 1. Automated Build & Type Verification

- [x] **Linter / Type Checking**:

  ```bash
  npm run lint
  ```

  _Pass Criteria_: `tsc --noEmit` completes with zero errors.

- [x] **Production Build**:
  ```bash
  npm run build
  ```
  _Pass Criteria_: `vite build` and `esbuild server.ts` complete successfully, generating `dist/` and `dist/server.cjs`.

- [x] **Automated Unit & Express SIT Suite**:
  ```bash
  npm test
  ```
  _Pass Criteria_: Search tokenization/scoring, audio MIME sniffing, auth/path traversal rejection, sync payload validation & round-trips, SSRF protections, and AI input bounds pass with exit code 0.

---

## 2. Feature Acceptance Criteria Verification

- [x] **AC-1 (Intake & Summarization)**:
  - Submitting article text or URL invokes server proxy (`/api/articles/extract` / `/api/articles/summarize`).
  - Extracted title and summary are accurately displayed in the brief list.

- [x] **AC-2 (Voice Profiles & Audition)**:
  - All 5 voice profiles (Zephyr, Kore, Charon, Puck, Fenrir) are selectable in the Profile Panel.
  - Clicking "Audition" generates and plays a voice preview sample.

- [x] **AC-3 (Playback & Speed Controls)**:
  - Audio player plays, pauses, seeks, and skips tracks cleanly.
  - Speed slider adjusts between `0.5x` and `2.0x`. Quick preset buttons set exact speeds (`1.0x`, `1.25x`, `1.5x`, etc.).

- [x] **AC-4 (Playlists & Drag-and-Drop Reordering)**:
  - Users can create, view, and delete playlists.
  - Dragging track handles in a playlist reorders the queue correctly.

- [x] **AC-5 (Tokenized Search & Category Filters)**:
  - Search input filters articles by title, author, summary, tags, and categories in real time.
  - Filter chips ("All", "Saved", "Downloaded") filter the feed accurately.

- [x] **AC-6 (Speech Fallback & Haptic Pulse)**:
  - When offline or if TTS API fails, playback falls back to browser `window.speechSynthesis`.
  - Haptic feedback (`navigator.vibrate`) triggers on user interactions without console warnings.

- [x] **AC-7 (Cross-Device Sync & Authentication)**:
  - User registration and login generate JWT tokens anchoring data backup scope (`/api/auth/register`, `/api/auth/login`).
  - Briefs, playlists, and user preferences synchronize seamlessly via Express `/api/sync/save` and `/api/sync/get` endpoints with IndexedDB local persistence.

- [x] **AC-9 (Desktop Global Keyboard Shortcuts)**:
  - `Space` toggles Play/Pause, `N` skips to the next queued track, `P` skips to the previous track, `J`/`K` switch across navigation tabs, and `?` toggles the Shortcuts Help dialog (`Escape` dismisses).
  - Shortcuts automatically yield when focus rests inside editable fields, modifier keys or auto-repeat are active, `Space` targets native interactive widgets, or modal dialogs block background navigation.

---

## 3. Spec & Documentation Consistency Check

- [x] **SDD Alignment**:
  - Code changes match the definitions in `/specs/SYSTEM_SPEC.md`.
  - Any new behavior or scope change has been documented in `/specs/SYSTEM_SPEC.md` first.
  - Unclear requirements are flagged with `[NEEDS CLARIFICATION]`.

- [x] **Documentation Updates**:
  - `/README.md` accurately reflects project architecture and SDD workflow.
  - `/AGENTS.md` provides clear guidance for future AI agents.
  - `CHANGELOG.md` records all major additions, changes, and fixes.

---

## 4. Security & Data Integrity Verification

- [x] **AC-8.1 (Username Character Allowlist)**:
  - User registration rejects usernames with illegal characters or path traversal sequences (`../`).
  - Allowed username pattern: `/^[a-z0-9_-]{3,32}$/`.

- [x] **AC-8.2 (Token Secret Security)**:
  - `TOKEN_SECRET` documented in `.env.example` and verified on server initialization.

- [x] **AC-8.3 (SSRF Defense)**:
  - Article URL extractor rejects non-HTTP/HTTPS protocols and private RFC 1918/4193 / loopback / link-local addresses.

- [x] **AC-8.4 (Collision-Resistant IDs)**:
  - Articles and playlists use `crypto.randomUUID()` to prevent key collision overwrites in IndexedDB.

- [x] **AC-8.5 (Diagnostic Data Isolation)**:
  - Diagnostic test runner purges temporary test articles and progress entries to prevent cloud sync pollution.

- [x] **AC-8.6 (Destructive Action Confirmation)**:
  - Deleting briefs in `HomeDashboard` and deleting playlists in `PlaylistPanel` requires explicit user confirmation.

- [x] **AC-8.7 (Optimized Search Scoring)**:
  - `searchAndFilterArticles` in `search.ts` precomputes relevance scores once per item to avoid redundant score computation during sorting.

---

## 5. Bugs, Errors, and Defects Verification Checklist

- [x] **DEF-1 (SSRF Protection)**: Extract endpoint rejects non-HTTP protocols, RFC 1918 private IPs (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), RFC 4193 IPv6, loopback (`127.0.0.1`), and link-local (`169.254.0.0/16`).
- [x] **DEF-2 (Gemini API Models)**: AI endpoints utilize `@google/genai` (`^3.7.0`) with `gemini-4-hydrogen` for summarization/extraction/grounding and `gemini-3.8-flash-lite-tts` (`v1beta` `getTtsAI()`) for TTS synthesis.
- [x] **DEF-3 (Port Isolation in Tests)**: `server.ts` checks `NODE_ENV !== "test"` before binding to port 3000, exports `createApp()`, and `.unref()`s interval timers for clean SIT test shutdown.
- [x] **DEF-4 (Server Sync Safety)**: `syncWithServer` executes atomic bidirectional updates without wiping unsynced local IndexedDB entries.
- [x] **DEF-5 (Memory Leak Cleanup)**: Deleting an article cleans playlist references and evicts cached `HTMLAudioElement` instances from `audioElementsCache`.
- [x] **DEF-6 (Audio Slider Scrubbing)**: Scrubbing audio progress bar does not cause UI jitter or haptic vibration spam.
- [x] **DEF-7 (Relative Skip Timing)**: 15s skip backward/forward operates relative to `activePos` for accurate jumping.
- [x] **DEF-8 (Filtered Drag-and-Drop)**: Drag-and-drop track reordering in playlists works accurately when a search query filter is active.
- [x] **DEF-9 (Firefox Drag-and-Drop)**: HTML5 drag-and-drop includes `dataTransfer.setData` payload for Firefox compatibility.
- [x] **DEF-10 (Tailwind Class Sanity)**: Codebase has zero invalid Tailwind class references (`zinc-750`, `zinc-850`, `w-4.5`).
- [x] **DEF-11 (Search Null Safety)**: Search tokenization and scoring handle `undefined`, `null`, and empty strings safely without throwing `TypeError`.
- [x] **DEF-12 (Accessibility Semantics)**: Audio player and navigation controls include comprehensive `aria-label`, `aria-current="page"`, `role="dialog"`, and Escape key handlers.
- [x] **DEF-13 (Production Secret Enforcer)**: Server startup halts with fatal error if `TOKEN_SECRET` is unset in production environments.
- [x] **DEF-14 (Startup Env Validation)**: Server validates `GEMINI_API_KEY` presence and expected key prefix on startup before binding listeners.
- [x] **DEF-15 (API Rate Limiting)**: Express rate limiters throttle traffic (60 req/min global, 15 req/min AI routes) with HTTP 429 status code.
- [x] **DEF-16 (Input Length Limits)**: Endpoints reject oversized input payloads (`/api/articles/summarize` > 50k, `/api/articles/search-news` > 200, `/api/articles/tts` > 10k).
- [x] **DEF-17 (Structured Error Logger)**: All server errors output JSON structured logs with ISO timestamps, endpoints, status codes, and masked internal stack traces.
- [x] **DEF-18 (Auth Warning Logging)**: Failed login attempts log server-side security warnings while returning safe generic error responses to clients.
- [x] **DEF-19 (HTML Title & Meta Tags)**: `index.html` renders `<title>CommuteBrief — Smart Commute Audio Briefings</title>` and OpenGraph description tags.
- [x] **DEF-20 (Git Ignore Data Protection)**: `.gitignore` includes `data/` and `*.db` rules to prevent user database or secret leaks in repository commits.
- [x] **DEF-21 (Rate Limiter Memory Sweep)**: `server.ts` executes a periodic 10-minute sweep purging stale IP keys from `rateLimitStore` to prevent in-memory map leakage.
- [x] **DEF-22 (Adaptive Surface Contrast)**: `IntakePanel.tsx` and `PlaylistPanel.tsx` adapt contrast in light mode with crisp `bg-white` cards and `text-zinc-900` body text.
- [x] **DEF-23 (Color Standard Enforcement)**: Prohibited purple and indigo utilities removed across player controls and dashboard badges, standardizing on `emerald`.
- [x] **DEF-24 (Function Hoisting & Ref Safety)**: Circular function dependencies between `togglePlayPause` and `playArticle` resolved via `playArticleRef` mutable ref.
- [x] **DEF-25 (Unused Code & Import Pruning)**: All unused types, unused `db.ts` helpers, unused `SyncData` import, unused CSS classes, unused component state, and unused icon imports purged cleanly.
- [x] **DEF-26 (Session Secret, Password Timing & Token Storage)**: No static signing secret fallback, binary `crypto.timingSafeEqual` hash verification, 256-char password cap, and memory-only client session tokens verified.
- [x] **DEF-27 (Extended SSRF & Redirect Defense)**: Bracketed IPv6, IPv4-mapped IPv6, ULA/CGNAT/metadata hosts, DNS resolution checks, manual redirect validation, and non-content HTML tag stripping verified.
- [x] **DEF-28 (Atomic File Writes & Path Confinement)**: `withUsersLock`, temp-file + rename persistence, `baseDir + path.sep` guard, and `isValidSyncPayload` schema validation verified.
- [x] **DEF-29 (API Routing Isolation & Proxy Trust)**: `/api/*` JSON 404 handler and `trust proxy` configuration verified.
- [x] **DEF-30 (Audio MIME Sniffing & Volume Wiring)**: `buildAudioDataUrl` WAV/MP3 detection and live `AppContext` volume updates on both `<audio>` and `SpeechSynthesisUtterance` verified.
- [x] **DEF-31 (Bi-Directional Sync Integrity & Atomic Playlist Queue)**: Immediate ref updates, deletion tombstones, `updatedAt`/`lastPlayed` conflict merges, and atomic `playPlaylist()` verified.
- [x] **DEF-32 (In-App Modals & Zero Alert Calls)**: All `window.alert`/`window.confirm` usages replaced by accessible `role="dialog"` modals and inline dismissible error alerts.
- [x] **DEF-33 (Full Light/Dark Theme Parity)**: `ProfilePanel.tsx` and `src/index.css` adapt seamlessly across light and dark modes on emerald accents.
- [x] **DEF-34 (Accessibility, DnD Isolation & Timer Cleanups)**: Mobile mini-player offset (`bottom-[59px]`), valid `<textarea rows={3}>`, `QueuePanel` drag conflict fix, slider `aria-label`s, menu dismissal, timeout cleanups, and grounded link validation verified.
- [x] **DEF-35 (Search Punctuation Stripping & Test Runner)**: `tokenize()` strips surrounding punctuation cleanly so `src/utils/search.test.ts` (17 tests) and `scripts/sit_verify.ts` pass together under `npm test`.
- [x] **DEF-36 (Playlist Ordering, Queue Drag Reset & Accessible Player/UI)**: Custom playlist track order preserved when search is empty, semantic `<button>` cards/mini-bar, global pointer/dragend reset on `QueuePanel`, auto-collapse on removed track, accurate sync banner, and signup validation hints verified.
- [x] **DEF-37 (Connection Pinning, Sync Write Locks & Strict Schema Validation)**: Unresolvable DNS hostnames blocked cleanly, pinned-IP HTTP/HTTPS fetches preserve TLS/redirect checks, per-user sync write locks serialize disk writes, malformed sync arrays rejected, and `buildAudioDataUrl` enforces `audio/*` MIME allowlist.
- [x] **DEF-38 (Persistent Tombstones, Account Isolation & Speech Synthesis Controls)**: Deletion tombstones persist in IndexedDB across reloads, account switching isolates/clears prior user stores and cached `<audio>` elements, progress timers clean up reliably, and `SpeechSynthesis` supports live word-offset seeks and speed restarts.
