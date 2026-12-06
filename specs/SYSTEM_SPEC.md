# SYSTEM_SPEC.md - CommuteBrief System Specification

## 1. Purpose

**CommuteBrief (CommuteNews)** is a full-stack, audio-first single-page web application (SPA) designed to optimize daily commutes. It accepts pasted text articles or web news URLs, converts them into concise, structured summaries using server-side Gemini AI models, synthesizes natural-sounding audio briefings using AI voice models or browser-native Text-to-Speech (TTS) fallbacks, and provides **cross-device synchronization** for playlists and user briefs powered by Express JWT Authentication, server-side sync endpoints (`/api/sync`), and client-side IndexedDB persistence.

---

## 2. Scope

### In-Scope Capabilities

1. **Article, Link & Live Search Intake**:
   - URL extraction and text summarization via Express `/api/articles/extract` and `/api/articles/summarize` proxy routes.
   - Real-time Gemini Search Grounding via Express `/api/articles/search-news` proxy route, allowing users to search real-time news articles or topics before generating audio summaries.
   - Grounded web sources / citations extraction and display.
   - Voice profile customization (Zephyr, Kore, Charon, Puck, Fenrir) with live audition preview capabilities.
2. **Audio Synthesis & Playback**:
   - Server-side TTS synthesis via Gemini / `@google/genai` API (`/api/articles/tts`).
   - Browser-native `window.speechSynthesis` graceful fallback when offline or when API limits/errors occur.
   - Custom audio player controls: Play/Pause, Seek Bar, Volume, Skip Next/Previous, Sleep Timer, and Speed Control (`0.5x` to `2.0x` with quick presets).
3. **Queue & Playlist Management**:
   - Interactive playlist creation, track reordering (HTML5 drag-and-drop), track additions, and removal.
   - Up-next queue playback sequence with automatic track progression upon completion.
4. **Search & Category Filtering**:
   - Tokenized fuzzy search utility (`src/utils/search.ts`) filtering articles across titles, summaries, authors, categories, tags, and saved/downloaded states in `HomeDashboard` and `PlaylistPanel`.
5. **Persistence & Offline Support**:
   - Client-side IndexedDB persistence (`src/lib/db.ts`) for local audio caching, articles, playlists, listening history, voice preferences, and audio progress tracking.
   - Offline detection and seamless state fallback.
6. **Cross-Device Synchronization (Express Sync API)**:
   - Server-side cross-device sync across devices for user briefs (`Article[]`), custom playlists (`Playlist[]`), and user preferences (`UserPreferences`) via `/api/sync/save` and `/api/sync/get`.
   - JWT Authentication (`/api/auth/register`, `/api/auth/login`) anchoring user isolation scope.
   - Offline-first architecture where local IndexedDB operations sync to Express server file storage (`data/sync_{username}.json`) upon network reconnection.
7. **Haptic Feedback**:
   - Hardware/browser `navigator.vibrate` haptic pulses for tab switches, playback actions, track skips, speed changes, and track completion.
8. **Desktop Keyboard Shortcuts**:
   - Global keyboard navigation and audio playback controls (`Space` play/pause, `N` next track, `P` previous track, `J`/`K` tab switching, `?` shortcuts help dialog, `Escape` dialog dismissal) scoped cleanly away from editable inputs, interactive buttons/controls, and blocking modals.

---

## 3. Server Sync Architecture & Persistence Spec

### 3.1 Data Hierarchy & Sync Schema (`SyncData`)

Data is stored server-side under `data/sync_{username}.json` and communicated via JSON payloads over `/api/sync/save` and `/api/sync/get`:

#### Entity: `Article` (`UserBrief`)

- **Properties**:
  - `id` (`string`, required): Unique identifier (`crypto.randomUUID()`).
  - `title` (`string`, required): Title of the article or news brief.
  - `author` (`string`, optional): Author attribution.
  - `summary` (`string`, required): Gemini-generated concise summary text.
  - `originalText` (`string`, optional): Extracted or pasted raw article text.
  - `url` (`string`, optional): Original source website URL.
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
  - `deletedAt` (`string`, required): ISO deletion timestamp (retained up to 30 days / max 500 entries).

#### Entity: `UserPreferences` (`UserSettings`)

- **Properties**:
  - `voiceName` (`string`, required): Selected voice profile ID (`Zephyr`, `Kore`, `Charon`, `Puck`, `Fenrir`).
  - `playbackSpeed` (`number`, required): Preferred speed factor (`0.5` to `2.0`).
  - `summaryLength` (`string`, required): Desired summary depth (`short`, `medium`, `detailed`).
  - `summaryTone` (`string`, required): Desired summary style (`professional`, `engaging`, `concise`).
  - `theme` (`string`, required): UI theme selection (`dark`, `light`).

#### Payload Envelope: `SyncData`

- **Properties**: `articles` (`Article[]`), `playlists` (`Playlist[]`), `progress` (`PlaybackProgress[]`), `preferences` (`UserPreferences`), `queue` (`string[]`), optional `deletedArticles` (`TombstoneRecord[]`), and optional `deletedPlaylists` (`TombstoneRecord[]`).

---

### 3.2 Security & Authorization Model

The Express server enforces HMAC-signed session token authorization and input security:

1. **User Authorization Isolation**: Sync requests require `Authorization: Bearer <token>` verified using `TOKEN_SECRET` (cryptographically random fallback generated per-process outside production; strictly required in production) and `crypto.timingSafeEqual`. Session tokens remain strictly in client memory state.
2. **Username Safety & Path Confinement**: Username allowlist regex (`/^[a-z0-9_-]{3,32}$/`) and explicit path separator confinement (`DATA_DIR + path.sep`) prevent path traversal attacks when referencing `data/sync_{username}.json`, protected by per-user write serialization locks (`withUserSyncLock`).
3. **Payload & Network Boundary Limits**: Route limiters (`rateLimitStore` bounded and periodically swept), JSON body bounds, strict item-level sync payload validation on both server (`isValidSyncPayload`) and client (`ApiService.getBackupData()`), `audio/*` MIME validation (`buildAudioDataUrl`), DNS-pinned public IP HTTP/HTTPS requests (`resolveSafePublicIp` failing closed on DNS errors), and manual redirect hop checks protect backend endpoints.
4. **Local IndexedDB Security & Account Isolation**: Local client data is scoped within browser IndexedDB (`commutenews_db`), session tokens are never stored in `localStorage`, and switching signed-in accounts clears the prior owner's local library before loading the active user's cloud backup.

---

### 3.3 Synchronization Logic & Conflict Resolution

1. **Offline-First Local Writes**: Client mutations update in-memory refs immediately and write to local IndexedDB (`src/lib/db.ts`) for zero-latency UI reactivity.
2. **Bi-Directional Server Sync**:
   - `syncWithServer()` fetches latest backup via `ApiService.getBackupData(token)` and pushes merged data via `ApiService.backupData(token, payload)` under per-user server write locking.
3. **Conflict Resolution Strategy**: Last-write-wins timestamp merging (`updatedAt ?? createdAt` for articles/playlists, `lastPlayed` for playback progress) paired with persistent IndexedDB deletion tombstones (`deletedArticles`, `deletedPlaylists`, pruned after 30 days / max 500 entries) and `localPrefsDirtyRef` prevents deleted records from resurrecting across reloads or local edits from being overwritten.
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
| **AC-1.1** | Intake         | Submitting a valid text or URL invokes server endpoints `/api/articles/extract` or `/api/articles/summarize` and returns a structured brief title and summary.                         |
| **AC-1.2** | Intake         | Missing or invalid URLs present user-friendly error feedback without crashing the application.                                                                                |
| **AC-2.1** | Voice          | The Profile panel displays 5 distinct voice profiles (Zephyr, Kore, Charon, Puck, Fenrir) with tone descriptions.                                                             |
| **AC-2.2** | Voice          | Clicking the preview control generates and plays a short audio preview clip from `/api/articles/tts`.                                                                         |
| **AC-3.1** | Playback       | The podcast player supports Play/Pause, Seek, Volume, 15s Skip Forward/Backward, and Sleep Timer.                                                                             |
| **AC-3.2** | Playback       | The speed slider allows smooth adjustments from `0.5x` to `2.0x` in `0.05x` steps, alongside quick preset buttons (`0.5x`, `1.0x`, `1.25x`, `1.5x`, `1.75x`, `2.0x`).         |
| **AC-4.1** | Playlist       | Users can create, rename, and delete custom playlists.                                                                                                                        |
| **AC-4.2** | Playlist       | Tracks inside a playlist can be reordered using HTML5 drag-and-drop handles.                                                                                                  |
| **AC-5.1** | Search         | The search input in `HomeDashboard` and `PlaylistPanel` filters articles in real-time across titles, categories, authors, summaries, and tags.                                |
| **AC-5.2** | Search         | Category filters include "All", "Saved", "Downloaded", and topic categories.                                                                                                  |
| **AC-6.1** | Fallback       | If the server TTS endpoint fails or the device is offline, playback automatically falls back to browser `window.speechSynthesis`.                                             |
| **AC-6.2** | Haptics        | Supported actions (tab changes, play/pause, track completion) trigger distinct haptic vibration patterns via `navigator.vibrate`.                                             |
| **AC-7.1** | Sync           | JWT authentication anchors user sync scope and protects `/api/sync/save` and `/api/sync/get` endpoints.                                                                       |
| **AC-7.2** | Sync           | Creating, updating, or deleting briefs/playlists updates local IndexedDB and syncs to server storage via `/api/sync/save`.                                                  |
| **AC-7.3** | Sync           | User preferences and brief data synchronize across authenticated devices via `/api/sync/get` and `/api/sync/save`.                                                          |
| **AC-7.4** | Sync           | Server authorization strictly validates JWT Bearer tokens and username regex allowlists (`/^[a-z0-9_-]{3,32}$/`).                                                            |
| **AC-8.1** | Security       | Registration enforces username character allowlist (`/^[a-z0-9_-]{3,32}$/`) to eliminate path traversal risks in user sync file storage.                                      |
| **AC-8.2** | Security       | `TOKEN_SECRET` environment variable is documented in `.env.example` and validated for token signature security.                                                               |
| **AC-8.3** | Security       | URL extraction (`/api/articles/extract`) enforces HTTP/HTTPS scheme check and blocks private IP, loopback, and link-local ranges against SSRF.                                |
| **AC-8.4** | Data Integrity | Articles and playlists generate collision-resistant UUIDs (`crypto.randomUUID()`) to preserve IndexedDB key safety.                                                           |
| **AC-8.5** | Data Integrity | Diagnostic tests purge temporary progress records and test entries to prevent sync data pollution.                                                                           |
| **AC-8.6** | UX / Safety    | Permanent deletion of briefs and playlists requires user confirmation to prevent accidental loss.                                                                             |
| **AC-8.7** | Performance    | Search filtering precomputes relevance scores once per item rather than recomputing inside sorting comparators.                                                               |
| **AC-9.1** | Accessibility  | Global keyboard shortcuts trigger Play/Pause (`Space`), Next Track (`N`), Previous Track (`P`), Next/Previous Tab (`J`/`K`), and toggle the Shortcuts Help dialog (`?`, dismissed via `Escape`). |
| **AC-9.2** | Accessibility  | Keyboard shortcuts are suppressed when modifier keys (`Ctrl`/`Meta`/`Alt`) are held, key auto-repeat is active, focus is inside an editable element (`input`, `textarea`, `select`, `contenteditable`), or a modal dialog blocks background actions. |
| **AC-9.3** | Accessibility  | `Space` prevents default page scrolling only when handled globally and yields to native activation when focus rests on interactive buttons, links, sliders, or ARIA widgets. |

---

## 6. Non-Goals

- **External RSS Feed Crawler**: Background automatic crawling of arbitrary third-party RSS feeds is out of scope.
- **Public Community Brief Sharing**: Public brief social feeds or uncontrolled cross-user data access are excluded; data access is strictly locked to the authenticated owner.
- **Binary Audio Storage in Sync Payload**: Raw audio blob binaries are NOT stored inside sync JSON payloads; audio streams and local audio files are cached in IndexedDB or Web Audio memory to keep sync payloads lightweight.

---

## 7. Bugs, Errors, and Defects Fixed

### 7.1 Backend, Server & API Security Defects

- **SSRF Defense Vulnerability Fix (DEF-1)**: Implemented strict HTTP/HTTPS protocol checks and blocked private RFC 1918/4193 IP ranges, loopback (`127.0.0.1`), and link-local addresses in `/api/articles/extract`.
- **Model Alignment & Deprecated API Removal (DEF-2)**: Updated `@google/genai` SDK (`^3.7.0`) and server models in `server.ts` to `gemini-4-hydrogen` (summarization, extraction, search grounding) and `gemini-3.8-flash-lite-tts` (`v1beta` `getTtsAI()` client for audio synthesis).
- **Server Port Isolation in Tests (DEF-3)**: Guarded `startServer()` in `server.ts` to prevent automatic port binding on port 3000 during test execution (`NODE_ENV === "test"`) and exported `createApp()`.
- **Production Secret Management (DEF-13)**: Configured mandatory `validateEnvironment()` startup check that halts server execution if `TOKEN_SECRET` is unset in production (`NODE_ENV === "production"`).
- **Startup Environment Validation (DEF-14)**: Added startup validation for `GEMINI_API_KEY` presence and format warnings to fail fast before binding listeners.
- **API Rate Limiting Middleware (DEF-15)**: Implemented sliding-window in-memory rate limiters (60 req/min global, 15 req/min AI routes) returning HTTP 429 when thresholds are exceeded.
- **Input Length Bounds Enforcement (DEF-16)**: Added strict character limits across AI endpoints (`/api/articles/extract` url <= 2000 chars, `/api/articles/summarize` text <= 50,000 chars, `/api/articles/search-news` query <= 200 chars, `/api/articles/tts` text <= 10,000 chars).
- **Structured Error Logging & Observability (DEF-17)**: Replaced raw `console.error` with a structured `logStructured` logger providing JSON timestamps, paths, status codes, and masked internal stack traces.
- **Auth Server Log Context & Generic Client Errors (DEF-18)**: Added server-side security warnings for invalid login attempts without leaking detailed error states or stack traces to clients.
- **JSON Parsing & Prompt Security**: Fixed markdown code block stripping and string escaping in `cleanAndParseJson` to prevent JSON syntax exceptions from LLM responses.
- **JWT & Auth Security**: Fixed token expiration validation (7-day validity) and sanitized error responses.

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
- **Password Comparison Timing & Sync Atomicity (DEF-28)**: Added `crypto.timingSafeEqual` binary hash checks (`verifyPasswordHash`), 256-char password length cap, `withUsersLock` async mutex + atomic temp-file renames, directory separator confinement (`baseDir + path.sep`), and `isValidSyncPayload` validation.
- **Server Testability, Proxy Trust & API 404 Guard (DEF-29)**: Added `app.set("trust proxy", 1)`, JSON 404 catch-all for `/api/*`, `.unref()` on the rate-limit cleanup timer, and extracted `createApp()` for SIT execution (`scripts/sit_verify.ts`).
- **Audio MIME Type Sniffing & Player Volume Wiring (DEF-30)**: Updated `/api/articles/tts` and `ApiService.generateTTS` to propagate actual audio MIME types (`buildAudioDataUrl` sniffing WAV/MP3 headers), and wired `PodcastPlayer` volume controls directly to `AppContext` (`playbackState.volume`, `setVolume`) for both `HTMLAudioElement` and `SpeechSynthesisUtterance`.
- **Bi-Directional Sync Conflict & Tombstone Integrity (DEF-31)**: Added `updatedAt` timestamps on mutations, immediately synchronized state refs (`articlesRef`, `playlistsRef`, `progressRef`, `preferencesRef`) prior to `scheduleSync()`, tracked tombstoned deletions (`deletedArticleIdsRef`, `deletedPlaylistIdsRef`) and `localPrefsDirtyRef`, merged playback `progress` by `lastPlayed`, and added atomic `playPlaylist()`.
- **Non-Blocking Confirmation Modals & Zero-Alert Compliance (DEF-32)**: Replaced browser `window.confirm` and `window.alert` dialogs in `HomeDashboard.tsx`, `PlaylistPanel.tsx`, and `ProfilePanel.tsx` with accessible in-app dialogs (`role="dialog"`) and dismissible inline error banners.
- **Full Theme Parity & Emerald Palette Standardization (DEF-33)**: Refactored `ProfilePanel.tsx` and remaining CSS variables in `src/index.css` from hardcoded dark/indigo classes to light/dark theme-aware Tailwind utilities centered on `emerald`.
- **UI Accessibility, Gesture Isolation & Timer Cleanups (DEF-34)**: Fixed mobile mini-player overlap (`bottom-[59px]`), fixed `<textarea rows={3}>`, resolved `QueuePanel.tsx` Framer Motion vs HTML5 drag conflicts and unstable keys, added slider `aria-label`s and menu outside-click/Escape dismissal, cleaned up unmount timeouts, and sanitized external citation URLs (`isSafeHttpUrl`).
- **Search Punctuation Tokenization & Test Runner Alignment (DEF-35)**: Stripped punctuation (`!?;:"'()[]{}`) cleanly in `tokenize()` (`src/utils/search.ts`) per Section 3.4 and wired `src/utils/search.test.ts` into `npm test`.
- **Playlist Order Preservation & Accessibility Controls (DEF-36)**: Preserved custom `articleIds` order in `PlaylistPanel.tsx` when no search query is active, converted playlist cards to semantic `<button>` elements, refined `PodcastPlayer` mini-bar semantics and overlay state cleanup, and fixed `QueuePanel` drag-state lockouts.
- **DNS-Pinned SSRF Defense, Sync Validation & Per-User Lock (DEF-37)**: Closed DNS lookup error fallback and DNS rebinding window in `/api/articles/extract` with verified pinned-IP requests and strict 400 error rejection; added per-user sync write locks, stricter server/client sync schema validation, and audio MIME allowlist checks.
- **Persistent Tombstones, Account Isolation & Playback Engine Fixes (DEF-38)**: Persisted deletion tombstones across sessions in IndexedDB + sync payloads, isolated local storage cleanly across user account switches, cleared active progress intervals/audio cache entries reliably, and added offset-aware `SpeechSynthesis` seeking and live speed restarts.

---

## 8. Verification Protocol

1. **Type Safety**: Run `npm run lint` (`tsc --noEmit`) to confirm zero compilation or type errors.
2. **Production Bundle**: Run `npm run build` to verify Vite and esbuild server bundler success.
3. **Unit & Server SIT Suite**: Run `npm test` (`NODE_ENV=test tsx --test src/utils/search.test.ts && NODE_ENV=test tsx scripts/sit_verify.ts`) to verify search logic, MIME sniffing, keyboard shortcuts, auth/path traversal bounds, sync round-trips, SSRF protections, and AI input limits.
4. **Runtime Verification**: Verify that port `3000` serves the SPA and Express backend proxy cleanly.
