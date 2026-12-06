# IMPLEMENTATION_PLAN.md - SDD Implementation Plan & Roadmap

This document maps the **CommuteBrief / CommuteNews** codebase components to the requirements defined in `/specs/SYSTEM_SPEC.md` and outlines the Spec-Driven Development roadmap for future agent iterations.

---

## 🏛️ System Architecture Mapping

| Component / File                     | Purpose                                                                                                                                                                                            | Corresponding Spec Criteria            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `server.ts`                          | Express backend proxy handling Gemini API summarization (`/api/articles/summarize`, `/api/articles/extract` with pinned-IP URL validation), search grounding (`/api/articles/search-news`), TTS synthesis (`/api/articles/tts`), auth (`/api/auth/*`), and per-user lock-serialized sync storage (`/api/sync/save`, `/api/sync/get`). | AC-1.1, AC-1.2, AC-2.2, AC-7.1 - AC-7.4 |
| `src/types.ts`                       | Shared immutable TypeScript domain contracts (`Article`, `Playlist`, `PlaybackProgress`, `TombstoneRecord`, `UserPreferences`, `SyncData`, union types). | All ACs                                |
| `src/context/AppContext.tsx`         | Centralized React state management for articles, playback state, volume, queue, playlists, account-isolated storage, Web Speech seeking/speed fallback, and haptic triggers. Integrates bi-directional `syncWithServer()` with persistent IndexedDB tombstones. | AC-3.1, AC-3.2, AC-4.1, AC-6.1, AC-7.1 - AC-7.3 |
| `src/lib/api.ts`                     | Client API service wrapper communicating with Express authentication, AI, and sync endpoints (`backupData`, validated `getBackupData`, and `audio/*`-restricted `buildAudioDataUrl`). | AC-7.1, AC-7.2, AC-7.3                 |
| `src/components/PodcastPlayer.tsx`   | Persistent audio player panel with expanded view, speed slider (`0.5x`-`2.0x`), volume slider wired to context, sleep timer, seek bar, and voice badge. | AC-3.1, AC-3.2                         |
| `src/components/HomeDashboard.tsx`   | Main briefing feed with tokenized search bar, category filter chips ("All", "Saved", "Downloaded"), audio card interactions, queue management, local/cloud refresh status, and accessible delete dialog. | AC-5.1, AC-5.2, AC-8.6                 |
| `src/components/PlaylistPanel.tsx`   | Playlist manager featuring creation, custom-order preservation, atomic playback, track reordering (HTML5 drag-and-drop), inline search, and accessible delete dialog. | AC-4.1, AC-4.2, AC-5.1, AC-8.6         |
| `src/components/IntakePanel.tsx`     | Article submission interface supporting validated URL extraction, raw text input, Gemini Search Grounding real-time news search, sanitized grounded web sources preview, and voice/summary customization. | AC-1.1, AC-1.2                         |
| `src/components/ProfilePanel.tsx`    | Theme-adaptive auth panel (with signup constraints), cloud backup trigger, voice profile selector (Zephyr, Kore, Charon, Puck, Fenrir) with live preview, and inline error banner. | AC-2.1, AC-2.2                         |
| `src/utils/search.ts` & `src/utils/search.test.ts` | Tokenized fuzzy search utility with punctuation stripping and 17-test verification suite scoring titles, categories, authors, tags, and summaries. | AC-5.1, AC-5.2                         |
| `src/lib/db.ts`                      | IndexedDB client wrapper managing durable local persistence for articles, playlists, playback progress, deletion tombstones, and active account owner state. | AC-6.1, AC-7.2                         |
| `src/App.tsx`                        | Top-level application shell, desktop sidebar & mobile navigation, touch swipe tab navigation, theme toggle, global keyboard shortcut wiring, and accessible Shortcuts Help dialog. | AC-9.1, AC-9.2, AC-9.3                 |
| `src/hooks/useKeyboardShortcuts.ts`  | Pure shortcut action resolver, target/dialog/modifier guard helpers, and global `keydown` listener hook supporting playback (`Space`, `N`, `P`), tab switching (`J`, `K`), and help modal (`?`, `Escape`). | AC-9.1, AC-9.2, AC-9.3                 |
| `scripts/sit_verify.ts`              | Automated unit and Express SIT suite testing search, MIME sniffing, keyboard shortcut resolution/guards, auth/path confinement, sync round-trips/schema rejection, DNS-pinned URL extraction guards, and AI bounds. | AC-1 to AC-9                           |
| `scripts/verify_and_prepare_push.sh` | Automated verification and Git push preparation script executing linting, compilation, git initialization, and staging. | AC-1 to AC-9                           |

---

## 🚀 SDD Implementation Roadmap

### Phase 1: Core Foundation & Spec Alignment (Completed)

- [x] Full-stack Node/Express + Vite architecture setup on Port `3000`.
- [x] Gemini API integration for text summarization and TTS voice synthesis.
- [x] Local IndexedDB persistence engine (`src/lib/db.ts`).
- [x] Web Speech API (`window.speechSynthesis`) fallback for offline playback.

### Phase 2: Enhanced User Experience & Search (Completed)

- [x] Custom Playback Speed Slider (`0.5x` to `2.0x`) with quick presets.
- [x] AI Narrator Voice Customization with live audition previews in Profile Panel.
- [x] Tokenized fuzzy search utility in Home Dashboard and Playlist Panel.
- [x] System-wide haptic feedback (`navigator.vibrate`) integration.

### Phase 3: SDD Documentation & Verification Assets (Completed)

- [x] Audit repository documentation and eliminate spec conflicts.
- [x] Create root `/AGENTS.md` specifying Spec-Driven Development rules.
- [x] Create `/specs/SYSTEM_SPEC.md` defining purpose, scope, Express JWT cross-device sync architecture, acceptance criteria, non-goals, and validation protocols.
- [x] Create `/specs/IMPLEMENTATION_PLAN.md` mapping architecture to spec criteria.
- [x] Create `/specs/VALIDATION_CHECKLIST.md` providing a verification protocol for future agents.
- [x] Create `/scripts/verify_and_prepare_push.sh` executable asset for automated verification and Git setup.
- [x] Update `/README.md` to explain the SDD workflow to human developers and AI tools.

### Phase 4: Express Cross-Device Synchronization Architecture (Completed)

- [x] Formally define `SyncData` payload schema (`Article`, `Playlist`, `UserPreferences`) in `/specs/SYSTEM_SPEC.md`.
- [x] Define Express JWT security model & username allowlist in `/specs/SYSTEM_SPEC.md` for `/api/sync/save` and `/api/sync/get` endpoints.
- [x] Outline offline-first bi-directional sync strategy (IndexedDB cache + Express server JSON backup reconciliation).

### Phase 5: Gemini Search Grounding Integration (Completed)

- [x] Integrate `@google/genai` Search Grounding (`{ tools: [{ googleSearch: {} }] }`) with model `gemini-4-hydrogen`.
- [x] Add server API endpoint `/api/articles/search-news` returning grounded news summaries and citations/sources.
- [x] Extend `IntakePanel` with a dedicated "Live Search" tab for searching real-time news articles and topics.
- [x] Render grounded search summaries with source URL links and one-click "Add & Play Audio Now" / "Save to Briefs" actions.

### Phase 6: Security, SSRF, & Data Integrity Hardening (Completed)

- [x] Enforce strict username allowlist (`/^[a-z0-9_-]{3,32}$/`) in registration and sync handlers to eliminate path traversal vulnerabilities.
- [x] Enforce and document `TOKEN_SECRET` in `.env.example` and server startup checks for token signature security.
- [x] Implement SSRF guard in `/api/articles/extract` blocking non-HTTP/HTTPS schemes, private RFC 1918/4193 IP ranges, loopback, and link-local addresses.
- [x] Upgrade article and playlist creation in `AppContext.tsx` to use collision-resistant UUIDs (`crypto.randomUUID()`).
- [x] Add `deleteProgress` in `db.ts` and clean up diagnostic test entries in `ProfilePanel.tsx` to prevent cloud sync pollution.
- [x] Add user confirmation prompts on brief and playlist deletion in `HomeDashboard.tsx` and `PlaylistPanel.tsx`.
- [x] Optimize search scoring in `src/utils/search.ts` by precomputing scores once per item prior to sorting.
- [x] Harden external link attributes in `IntakePanel.tsx` with `rel="noopener noreferrer"`.

### Phase 7: Code Quality, Refactoring & Strict Typing Hardening (Completed)

- [x] Eliminate raw `any` types across `server.ts`, `IntakePanel.tsx`, and `ProfilePanel.tsx` with explicit domain interfaces (`SummaryLength`, `SummaryTone`, `VoiceName`, `GroundingChunk`, `PartWithInlineData`).
- [x] Standardize error handling in UI panels using `unknown` and `getErrorMessage` helper function.
- [x] Wire up `clearPlaybackErrorLater` in `AppContext.tsx` for 6-second auto-dismissal of playback error banners.
- [x] Refactor `AppContext.tsx` using `playArticleRef` to break circular dependency and hoisting fragility between `togglePlayPause` and `playArticle`.
- [x] Clean up unused imports, dead code, and unused function arguments across `server.ts`, `PodcastPlayer.tsx`, `PlaylistPanel.tsx`, `ProfilePanel.tsx`, `QueuePanel.tsx`, and `db.ts`.
- [x] Fix character class regex escape syntax in `src/utils/search.ts`.

### Phase 8: Theme Awareness & Prohibited Color Policy Refactor (Completed)

- [x] Refactor `IntakePanel.tsx` with complete light and dark theme awareness for all mode tabs, inputs, selects, cards, and grounded search citation previews.
- [x] Refactor `PlaylistPanel.tsx` with full theme adaptation across headers, search inputs, playlist cards, cover banners, track items, and creation/rename modal dialogs.
- [x] Remove prohibited `purple` and `indigo` Tailwind utility classes across `PodcastPlayer.tsx` and `HomeDashboard.tsx`, standardizing on `emerald` accents.
- [x] Polish navigation inactive button contrast in `App.tsx` and `HomeDashboard.tsx` for optimal readability in light theme.

### Phase 9: Comprehensive Security, SDK Upgrade, Playback, Theme Parity & SIT Verification (Completed)

- [x] Upgrade `@google/genai` to `^3.7.0`, `express` to `4`, and `vite` to `6`; switch backend routes to `gemini-4-hydrogen` and `gemini-3.8-flash-lite-tts` (`v1beta` `getTtsAI()` client) with `buildAudioDataUrl` MIME sniffing.
- [x] Harden `server.ts` security: cryptographic `TOKEN_SECRET` dev fallback, constant-time `verifyPasswordHash`, password max length cap, advanced IPv4/IPv6/DNS-lookup/redirect SSRF defense, `withUsersLock` + atomic file renames, `baseDir + path.sep` confinement, `isValidSyncPayload`, `/api/*` JSON 404 handler, and `trust proxy`.
- [x] Remove `localStorage` session token persistence in `AppContext.tsx`, fix bi-directional sync timestamps (`updatedAt`) & tombstone tracking, add atomic `playPlaylist()`, wire context `volume` controls, and track `speechElapsedRef` seeking/resuming.
- [x] Fix remaining UI/theme/accessibility issues: convert `ProfilePanel.tsx` and `src/index.css` completely to emerald-accented light/dark theme parity, replace `window.alert`/`window.confirm` with inline banners and `role="dialog"` modals, fix `QueuePanel.tsx` drag conflicts & unstable keys, fix `PodcastPlayer.tsx` mobile offset & slider `aria-label`s, and sanitize grounded links in `IntakePanel.tsx`.
- [x] Create `scripts/sit_verify.ts` (`npm test`) and `walkthrough.md` covering automated unit/SIT verification and PoC traces.

### Phase 10: Desktop Global Keyboard Shortcuts & Accessibility (Completed)

- [x] Create `src/hooks/useKeyboardShortcuts.ts` with pure action resolution and target/modifier/dialog safety guards.
- [x] Integrate global shortcuts (`Space`, `N`, `P`, `J`, `K`, `?`, `Escape`), desktop header trigger, and accessible Keyboard Shortcuts modal in `src/App.tsx`.
- [x] Add unit assertions covering shortcut resolution and safety guards to `scripts/sit_verify.ts`.

### Phase 11: Audit Remediation — Search Tests, SSRF/DNS Pinning, Sync Isolation & Player/Playlist Fixes (Completed)

- [x] Strip punctuation in `tokenize()` (`src/utils/search.ts`) and run `src/utils/search.test.ts` inside `npm test`.
- [x] Harden `server.ts` SSRF defense (fail closed on DNS lookup errors, pin resolved public IP during HTTP/HTTPS fetches, validate redirect hops and response size), add per-user sync write locks + stricter `isValidSyncPayload`, and guard client `SyncData` & `audio/*` MIME types in `src/lib/api.ts`.
- [x] Fix playlist track order override, keyboard accessibility on playlist cards & mini-player, `QueuePanel` drag-state reset, `HomeDashboard` sync status banner, and `ProfilePanel` signup constraints.
- [x] Persist deletion tombstones in `src/lib/db.ts` + `AppContext.tsx`, isolate local store across user switches, evict stale audio cache/intervals, and support live seeking & speed updates in `SpeechSynthesis` playback.

---

## 🐛 Bugs, Errors, and Defects Fixed Thus Far

| Defect ID  | Category          | Description & Fix Summary                                                                                                                                                                                       | Impact   |
| ---------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| **DEF-1**  | Server / Security | Express extraction endpoint `/api/articles/extract` lacked SSRF safeguards. Added scheme checks (HTTP/HTTPS only) and blocked private IP blocks (RFC 1918/4193), loopback (`127.0.0.1`), and link-local ranges. | High     |
| **DEF-2**  | Server / Model    | Deprecated model aliases broke Gemini API integration. Upgraded `@google/genai` to `^3.7.0` and updated server endpoints to `gemini-4-hydrogen` and `gemini-3.8-flash-lite-tts` via dedicated `v1beta` client. | High     |
| **DEF-3**  | Server / Testing  | Server auto-bound to port 3000 during test suite execution. Added `NODE_ENV === "test"` guard to `startServer()`, exported `createApp()`, and unref'd rate-limit cleanup timer. | Medium   |
| **DEF-4**  | State / Sync      | `syncWithServer` wiped unsynced local data due to premature snapshotting. Implemented atomic bi-directional merges between IndexedDB and Express `/api/sync` backend storage. | High     |
| **DEF-5**  | State / Memory    | `deleteArticle` failed to purge deleted articles from user playlists and left stale `HTMLAudioElement` objects in `audioElementsCache`. Added automatic playlist cleaning and audio element eviction.           | Medium   |
| **DEF-6**  | Player / UI       | `PodcastPlayer` seek slider scrubbed erratically due to active audio position state updates during drag. Added `isDragging` and `dragPos` state separation.                                                     | Medium   |
| **DEF-7**  | Player / Logic    | 15s skip backward/forward calculated offsets from stale audio element `currentTime`. Updated calculation to evaluate against `activePos`.                                                                       | Low      |
| **DEF-8**  | Playlists / Drag  | HTML5 drag-and-drop playlist reordering mapped to wrong items when a search query was active. Mapped filtered drag indices back to original array indices.                                                      | Medium   |
| **DEF-9**  | Browser / Drag    | Drag-and-drop failed in Firefox due to missing dataTransfer payload. Added `e.dataTransfer.setData('text/plain', String(index))`.                                                                               | Medium   |
| **DEF-10** | Styling / CSS     | Invalid non-existent Tailwind CSS utilities (`zinc-750`, `zinc-850`, `w-4.5`) broke light/dark mode contrast. Replaced with standard Tailwind scale classes.                                                    | Low      |
| **DEF-11** | Search / Guard    | `tokenize`, `scoreArticle`, and `searchAndFilterArticles` crashed on undefined/null input. Added strict null, type, and array guards in `src/utils/search.ts`.                                                  | Medium   |
| **DEF-12** | Accessibility     | Missing button labels and dialog attributes in player overlay. Added `aria-label`, `role="dialog"`, `aria-current="page"`, and Escape key listener.                                                             | Low      |
| **DEF-13** | Server / Security | Production secret `TOKEN_SECRET` missing validation. Added `validateEnvironment()` startup check to halt execution if `TOKEN_SECRET` is unset in production.                                                    | Critical |
| **DEF-14** | Server / Config   | `GEMINI_API_KEY` validation occurred on first API request instead of startup. Added startup environment checks and format verification.                                                                         | High     |
| **DEF-15** | Server / DoS      | API routes lacked rate limiting protection. Created in-memory sliding-window rate limiters (60 req/min global, 15 req/min AI routes).                                                                           | High     |
| **DEF-16** | Server / DoS      | AI endpoints lacked payload length bounds. Added length checks (`/api/articles/summarize` <= 50,000 chars, `/api/articles/search-news` <= 200 chars, `/api/articles/tts` <= 10,000 chars).                      | High     |
| **DEF-17** | Server / Logging  | Unstructured console error logging lost context. Implemented `logStructured` for JSON formatted logs with timestamps, levels, paths, status codes, and stack trace masking.                                     | Medium   |
| **DEF-18** | Server / Security | Login failure error states leaked information. Added server-side warning logs for failed auth while returning generic client errors.                                                                            | Medium   |
| **DEF-19** | HTML / Branding   | `index.html` title tag contained generic default title. Updated to `CommuteBrief — Smart Commute Audio Briefings` with OpenGraph meta tags.                                                                     | High     |
| **DEF-20** | Git / Security    | `.gitignore` lacked explicit data directory rules. Added `data/` and `*.db` to `.gitignore` to prevent database secret leaks.                                                                                   | High     |
| **DEF-21** | Server / Memory   | In-memory sliding window rate limiter (`rateLimitStore`) accumulated empty keys indefinitely over time. Added periodic 10-minute cleanup sweep to purge stale keys.                                             | Low      |
| **DEF-22** | UI / Theme        | `IntakePanel` and `PlaylistPanel` hardcoded dark mode utility classes (`bg-zinc-900`, `text-white`), causing unreadable low-contrast elements when user switched to light theme. Added adaptive light/dark classes. | High     |
| **DEF-23** | Styling / Color   | `PodcastPlayer` and `HomeDashboard` contained prohibited purple/indigo accent colors violating project standards. Replaced with `emerald` primary accent. | Medium   |
| **DEF-24** | State / Hoisting  | `AppContext.tsx` contained circular reference/hoisting fragility between `togglePlayPause` and `playArticle`. Fixed using `playArticleRef` mutable ref pattern. | Medium   |
| **DEF-25** | Codebase / Clean  | Unused types (`SettingsKey`, `SettingsStoreShape`), unused `getStore`/`promisifyRequest` in `db.ts`, unused `SyncData` in `AppContext.tsx`, unused `.app-shell`/`.glass-panel` CSS rules, and unused imports purged cleanly. | Low      |
| **DEF-26** | Server / Auth     | Static dev fallback `TOKEN_SECRET`, non-constant-time password check, and `localStorage` token persistence risked credential forgery/exposure. Fixed with random secret generation, `crypto.timingSafeEqual`, 256-char cap, and memory-only tokens. | Critical |
| **DEF-27** | Server / SSRF     | Bracketed IPv6, IPv4-mapped IPv6 (`::ffff:...`), ULA/link-local IPv6, CGNAT, DNS rebinding, and redirect chains bypassed string host checks. Added full normalization, `dns.lookup` verification, manual redirects, and HTML tag stripping. | High     |
| **DEF-28** | Server / Storage  | Concurrent registrations risked `users.json` races and sync paths lacked trailing separator confinement. Added `withUsersLock`, atomic temp-file renames, `baseDir + path.sep` guard, and `isValidSyncPayload`. | High     |
| **DEF-29** | Server / Routing  | Missing `/api/*` JSON 404 catch-all returned SPA HTML on bad API calls, and un-unref'd cleanup timer blocked SIT process exit. Added JSON 404 middleware, `trust proxy`, and `.unref()`. | Medium   |
| **DEF-30** | Audio / Playback  | TTS previews ignored actual WAV/MP3 MIME headers and `PodcastPlayer` volume slider updated unused local state instead of `AppContext`. Fixed via `buildAudioDataUrl`, MIME propagation, and `setVolume` context wiring. | High     |
| **DEF-31** | State / Sync      | Stale state refs, missing `updatedAt` timestamps, missing deletion tombstones, and non-atomic playlist queue updates caused sync overwrites and queue races. Fixed ref updates, tombstones, `lastPlayed` progress merge, and `playPlaylist()`. | High     |
| **DEF-32** | UI / Modals       | `window.alert` (`ProfilePanel`) and `window.confirm` (`HomeDashboard`, `PlaylistPanel`) violated sandbox constraints. Replaced with dismissible inline error banners and `role="dialog"` confirmation modals. | Medium   |
| **DEF-33** | UI / Theme Parity | `ProfilePanel.tsx` hardcoded dark mode classes and `src/index.css` retained indigo tokens. Refactored both to full light/dark mode parity on emerald palette. | High     |
| **DEF-34** | UI / Accessibility| Mobile mini-player overlapped nav, `<textarea rows={2.5}>` was invalid, `QueuePanel` combined Framer/HTML5 drags with unstable keys, sliders lacked `aria-label`s, and `IntakePanel` didn't verify grounded URL protocols. Fixed all across components. | Medium   |
| **DEF-35** | Search / Tests    | `tokenize()` left punctuation attached to tokens, failing `src/utils/search.test.ts`, and `npm test` omitted `search.test.ts`. Fixed punctuation stripping and updated `npm test`. | Medium   |
| **DEF-36** | Playlist / UI     | `PlaylistPanel` re-sorted custom track order by `createdAt` when search was empty and used non-interactive `<div>` cards; `QueuePanel` pointer state could lock swipe-delete; `PodcastPlayer` mini-bar lacked clean semantics. Fixed all UI bugs. | High     |
| **DEF-37** | Server / Security | DNS lookup failures in `assertSafePublicUrl` bypassed blocking and `fetch` re-resolved DNS; sync lacked per-user write locks, strict item checks, client runtime validation, and `audio/*` MIME check. Hardened end-to-end. | High     |
| **DEF-38** | State / Playback  | In-memory tombstones were lost on reload, account switches merged prior user local data, stale audio cache/timers persisted, and Web Speech didn't apply seeks or live speed changes. Fixed all in `db.ts` and `AppContext.tsx`. | High     |

---

## 🔄 Agent Handoff Protocol

When a new task or issue is assigned:

1. **Check Spec**: Open `/specs/SYSTEM_SPEC.md` and verify if the requirement is defined.
2. **Update Spec First**: If changing existing behavior or adding a new feature, update `/specs/SYSTEM_SPEC.md` before making code changes.
3. **Execute & Test**: Implement changes incrementally and run verification (`npm run lint`, `npm test`, and `npm run build`).
4. **Validate**: Perform checks against `/specs/VALIDATION_CHECKLIST.md`.
5. **Update Roadmap**: Mark completed tasks in this plan and update `CHANGELOG.md`.
