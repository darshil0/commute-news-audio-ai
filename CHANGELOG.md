# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Extended SIT & unit assertions** (`scripts/sit_verify.ts`): Added unit and integration coverage for `sanitizeThinkingLevelForModel`, `pruneSyncTombstones` (via unit tests and `POST /api/sync/save`), account lifecycle routes (`/api/auth/change-password`, `/api/auth/logout-all`, `DELETE /api/auth/account`), `ALLOW_ANON_AI=true` + anonymous per-minute quota throttling (`429` + `Retry-After`), and degraded `GET /healthz` (`503`) responses.

### Changed

- **Package scripts & Node constraint** (`package.json`): Added `"engines": { "node": ">=22" }` and wired `cross-env` + recursive test globs (`src/**/*.test.ts`, `scripts/**/*.test.ts`) across `dev`, `start`, and `test`.
- **Branding consistency**: Updated desktop header text (`src/App.tsx`) and diagnostics panel heading (`src/components/ProfilePanel.tsx`) from `CommuteNews` to `CommuteBrief` while preserving `commutenews` in `package.json` and `CommuteNews` in `metadata.json`.
- **Environment & metadata hygiene**: Documented valid case-insensitive `GEMINI_THINKING_LEVEL` values in `.env.example` and removed template `og:image` / `twitter:image` tags pointing to external `bolt.new` assets from `index.html`.

### Fixed

- **Backend model & Readability extraction** (`server.ts`): Added `sanitizeThinkingLevelForModel` (upgrading `MINIMAL` to `LOW` on `gemini-4-*` and clamping `XHIGH` outside `gemini-4-neon`/`gemini-4-hydrogen`), supplied validated `finalUrl` context (`documentURI` / `baseURI`) to `@mozilla/readability`, and added `pruneSyncTombstones` (90-day TTL, deduplication keeping newest, 1,000-entry cap) inside `POST /api/sync/save`.
- **Client sync, tombstones & audio playback** (`src/context/AppContext.tsx`): Restored persisted `syncRev` from IndexedDB (`localDB.getSyncRev()`), stopped active audio/SpeechSynthesis playback and purged cached `<audio>` elements & queued IDs when remote tombstones delete the active track, kept `progressRef.current` synchronously up to date during playback, reset `currentTime = 0` when replaying finished cached audio, and persisted grounded `sources` citations in `addGroundedArticle`.
- **Intake, citations & UI accessibility** (`src/components/IntakePanel.tsx`, `HomeDashboard.tsx`, `ProfilePanel.tsx`, `PlaylistPanel.tsx`, `PodcastPlayer.tsx`, `QueuePanel.tsx`): Limited the `"Sign In"` CTA on extract/summarize errors to `401` responses, allowed grounded fallback when `ALLOW_ANON_AI=true`, passed grounded `sources` from `IntakePanel` and rendered `http:`/`https:` citation links in `HomeDashboard`, refactored `ProfilePanel` voice cards into non-nested sibling buttons with pending-request/validation guards and accessible labels, prevented background `Escape` handlers from closing the player while `#shortcuts-dialog` is open, and added missing `type="button"` / `void` annotations.
- **Lockfile restoration & zero-vulnerability audit**: Replaced leftover `bun.lock` with `package-lock.json` (`express@4.22.3` / `qs@6.16.2`), resolving the 2 earlier moderate `qs` advisories; `npm audit` and `npm audit --omit=dev` report `0` vulnerabilities across all severity levels (`critical`, `high`, `moderate`, `low`, `info`).

## [2.0.0] - 2026-12-05

### Security

- **[BREAKING] Authenticated AI routes**: `/api/articles/extract`, `/summarize`, `/search-news` and `/tts` now require a bearer token and enforce per-user quotas (`AI_USER_LIMIT_PER_MIN`, `AI_USER_LIMIT_PER_DAY`). Anonymous access is available only with `ALLOW_ANON_AI=true`, under stricter per-IP limits.
- **[BREAKING] Token format and status codes**: Tokens now carry `{sub, iat, exp, tv, v}`, expire after `AUTH_TOKEN_TTL_DAYS`, and are bound to a per-user token version. Tokens in the old format are rejected, so all users must sign in again. Authentication failures return `401` with `WWW-Authenticate: Bearer` instead of `403`.
- **[BREAKING] Password hashing upgrade**: Passwords use async key derivation with per-user stored parameters. Legacy records (`pbkdf2Sync`, 100000 iterations) are upgraded on the user's next successful login.
- **Login hardening**: Reserved usernames (`__proto__`, `constructor`, `prototype`) are rejected, users are stored in a prototype-safe structure, and unknown users get a dummy hash and the same `401` as a wrong password.
- **SSRF protection**: Address filtering now uses `net.BlockList` with full IPv4 and IPv6 reserved ranges, including IPv4-mapped forms. URLs with credentials and ports outside `ALLOWED_FETCH_PORTS` are rejected, and fetches have a 10 s total deadline and a content-type allowlist.
- **Prompt-injection hardening**: Source text is wrapped in `<source_text>` and handled as untrusted data. User-controlled strings are never placed in system instructions.
- **Rate limiting**: Keys are `name:identity` rather than request path, routing is case-sensitive and strict, the store is a bounded LRU, and `TRUST_PROXY` defaults to trusting nothing.
- **Headers and logging**: Added `helmet` with a CSP and `Cache-Control: no-store` on `/api`. Every request gets an `X-Request-Id`, and usernames and IPs are hashed or truncated unless `LOG_PII=true`.
- **Client bundle**: Added `scripts/check_bundle_secrets.ts` (`npm run check:secrets`), which fails if `dist/` contains `GEMINI_API_KEY` or an `AIza…` key pattern.

### Added

- **Account endpoints**: `POST /api/auth/change-password`, `POST /api/auth/logout-all`, and `DELETE /api/auth/account`.
- **Operations**: `GET /healthz`, a central error handler returning `{error, code, requestId}`, a configuration object with model, thinking-level, port, data-directory and limit settings, and retry with backoff and `Retry-After` on Gemini `429`/`500`/`503`.
- **Registration limits**: `REGISTER_LIMIT_PER_HOUR` and `MAX_USERS`.
- **Dependencies**: `helmet`, `zod`, `@mozilla/readability`, `linkedom` (runtime), and `cross-env` (development).
- **Tooling**: Tests are discovered by glob (`src/**/*.test.ts`, `scripts/**/*.test.ts`), and `scripts/sit_verify.ts` still runs. Added a GitHub Actions workflow (`.github/workflows/ci.yml`) and a production smoke test.
- **Documentation**: README sections for deployment constraints, upgrading, licensing, and logging retention.

### Changed

- **[BREAKING] Sync**: The stored sync file is now `{rev, updatedAt, data}`. `POST /api/sync/save` requires `baseRev` and returns `409 SYNC_CONFLICT` (with `serverRev` and `snapshot`) on a stale revision. The client keeps `lastKnownRev` per account, merges using the existing tombstone rules, and retries once.
- **[BREAKING] Extract response**: `/api/articles/extract` adds `source: "fetched" | "grounded"`. Fetch failures return `502 FETCH_FAILED` unless the request sets `allowGrounded: true`.
- **Honest AI failures**: Model output is validated with `zod`, and invalid output returns `502 MODEL_OUTPUT_INVALID`. Placeholder text is never returned as a success.
- **Sync payload validation**: Only validated fields are stored. Tombstones older than 90 days are dropped on save, and at most 1000 are kept per list, which bounds how long an offline device can still receive deletions.
- **Persistence**: File writes are atomic (write, fsync, rename), stale `*.tmp` files are swept at startup, and read errors other than `ENOENT` now return `500` instead of being treated as empty data.
- **Startup**: Side effects moved into `createApp(options)`, which returns `{ app, close() }`. `TOKEN_SECRET` is required unless `NODE_ENV` is `development` or `test`.
- **Production build**: The server no longer imports `vite` at startup, so production does not need dev dependencies.
- **Naming and docs**: UI branding uses `CommuteBrief` (`package.json` retains `"commutenews"` and `metadata.json` retains `"CommuteNews"` for compatibility), npm is the only supported package manager, and `engines.node` is `>=22`. Documentation now describes tokens as HMAC-signed session tokens rather than JWTs.

### Removed

- `bun.lock` (use `package-lock.json`).
- Any `vite.config.ts` definition that inlined secrets into the client bundle.

### Fixed

- **Missing server dependencies**: `helmet`, `zod`, `@mozilla/readability`, and `linkedom` were imported by `server.ts` but missing from `package.json`, so `npm run dev` crashed at startup with `ERR_MODULE_NOT_FOUND`.
- **CI script**: Added the `check:secrets` script that the CI workflow referenced but `package.json` lacked.
- **Dependency vulnerabilities**: Generated `package-lock.json` cleanly; `npm audit --audit-level=high` and `npm audit --omit=dev --audit-level=high` report 0 vulnerabilities.
- **Verification**: `npm run lint`, `npm test` (17 unit tests plus the Express SIT suite), `npm run build`, and `npm run check:secrets` pass.

## [1.9.4] - 2026-12-05

### Added

- **Search unit tests**: `npm test` now runs `src/utils/search.test.ts` (17 tests) and `scripts/sit_verify.ts`.
- **Persistent tombstones**: Article and playlist deletion tombstones are stored in IndexedDB across reloads (`src/types.ts`, `src/lib/db.ts`, `src/context/AppContext.tsx`).
- **UI hints**: Signup input validation hints in `ProfilePanel`.
- **Verification**: Extended checks in `scripts/sit_verify.ts`.

### Changed

- **Account isolation**: Local libraries and cached `<audio>` elements are isolated when switching signed-in accounts.
- **Offline speech**: Word-offset seeking and live playback speed updates work during Web Speech synthesis.
- **Playlist and queue UI**: Custom track order is preserved when search is empty. Playlist cards and mini-player track details are semantic `<button>` elements. `PodcastPlayer` collapses when its active track is removed, and `HomeDashboard` shows accurate local vs. cloud sync banners.
- **Server and client validation**: Added per-user write locks around sync saves, a bounded `rateLimitStore`, validated sync item structures and `getBackupData()` responses, and restricted `buildAudioDataUrl` MIME overrides to `audio/*` (`server.ts`, `src/lib/api.ts`).

### Fixed

- **Search tokenizing**: `tokenize()` strips leading and trailing punctuation so queries match reliably (`src/utils/search.ts`).
- **Connection pinning**: Article URL extraction fails closed on unresolvable hostnames and pins validated public IPs.
- **Progress intervals**: Active progress intervals are cleaned up reliably.
- **Queue drag**: `QueuePanel` drag-lockout state is fixed with window pointer and drag listeners.

## [1.9.3] - 2026-12-05

### Added

- **Global keyboard shortcuts** (`src/hooks/useKeyboardShortcuts.ts`): `Space` (play/pause), `N` (next), `P` (previous), `J`/`K` (cycle tabs), `?` (toggle Shortcuts Guide), `Escape` (close guide). The hook has pure action resolution and target, dialog, and modifier guards on a window-level `keydown` listener.
- **Accessible Shortcuts Guide** (`src/App.tsx`): A desktop header button (`#shortcuts-help-btn`) and a theme-aware `role="dialog"` guide (`#shortcuts-dialog`) with keyboard cap badges.
- **Tests**: Assertions for shortcut resolution, dialog precedence, and tab wrapping in `scripts/sit_verify.ts`.

### Changed

- **Shortcut isolation**: Shortcuts are suppressed in editable fields (`input`, `textarea`, `select`, `contenteditable`), during auto-repeat or `Ctrl`/`Meta`/`Alt` chords, when `Space` targets interactive widgets, and while modal dialogs are open. The `PodcastPlayer` `Escape` handler yields while `#shortcuts-dialog` is open.

## [1.9.2] - 2026-12-05

### Added

- **Verification**: `scripts/sit_verify.ts` (run by `npm test`) and `walkthrough.md` with automated unit/SIT checks and proof-of-concept traces.
- **Playback**: Atomic `playPlaylist()`, `speechElapsedRef` progress seeking and resuming, `updatedAt` timestamps, and deletion tombstones.
- **Server safeguards**: `withUsersLock` async mutex, `isValidSyncPayload`, `/api/*` JSON 404 fallback, and `trust proxy`.

### Changed

- **Dependencies and models**: Upgraded `@google/genai` to `^3.7.0`, `express` to `4`, and `vite` to `6`. Server models are now `gemini-4-hydrogen` (summarization, extraction, search grounding) and `gemini-3.8-flash-lite-tts` (`v1beta` `getTtsAI()` client).
- **Tokens**: Auth tokens are no longer persisted in `localStorage` and are held in memory only.
- **Audio**: TTS `mimeType` is propagated through `buildAudioDataUrl` header sniffing, and the `PodcastPlayer` volume slider is wired to `AppContext`.
- **Theme and accessibility**: `ProfilePanel.tsx` and `src/index.css` use emerald-accented light/dark parity. `window.alert` and `window.confirm` are replaced with inline alerts and `role="dialog"` modals. Slider `aria-label`s were added, and the textarea is `rows={3}`.

### Fixed

- **Queue drag**: Drag conflicts and unstable keys in `QueuePanel.tsx`.
- **Mobile layout**: Mini-player bottom offset (`bottom-[59px]`).

### Security

- Replaced the hardcoded `TOKEN_SECRET` dev fallback with `crypto.randomBytes(32).toString("hex")`.
- Added `crypto.timingSafeEqual` password checks, a 256-character password cap, atomic temp-file renames, and `baseDir + path.sep` path confinement.
- Extended SSRF defenses for IPv6, DNS lookups, and redirects.
- Sanitized external citation URLs.

## [1.9.1] - 2026-07-27

### Removed

- **Dead code and imports**: Unused types (`SettingsKey`, `SettingsStoreShape`) and the unused private method `getStore` from `src/lib/db.ts`. Unused Lucide imports (`ArrowDown` in `HomeDashboard.tsx`, `Check` in `PlaylistPanel.tsx`, `CheckCircle2`, `Volume2` and `Sparkles` in `ProfilePanel.tsx`) and the unused `isOnline` variable in `PodcastPlayer.tsx`.

### Changed

- **Audit**: Reviewed all modules under `/src` (`App.tsx`, `AppContext.tsx`, `server.ts`, components, utilities) for orphaned files and dead imports.
- **Verification**: `npm run lint` (`tsc --noEmit`) and `npm run build` pass.

## [1.9.0] - 2026-07-27

### Added

- Root `LICENSE` file and status badges in `README.md`.

### Changed

- **Documentation**: Updated `SYSTEM_SPEC.md`, `IMPLEMENTATION_PLAN.md`, `VALIDATION_CHECKLIST.md`, and `README.md` to match the code, including the Express token authentication (`/api/auth`) and cross-device sync (`/api/sync/save`, `/api/sync/get`) endpoints. The README's defect section was replaced with a `Specification & Maintenance` section.
- **Theme support**: `IntakePanel.tsx` and `PlaylistPanel.tsx` now support light and dark themes across containers, inputs, cards, modals, and banners.
- **Color policy**: Violet and indigo classes were replaced with `emerald` in `PodcastPlayer.tsx` and `HomeDashboard.tsx`.
- **Navigation**: Inactive buttons stay high-contrast in light theme (`App.tsx`, `HomeDashboard.tsx`).

## [1.8.0] - 2026-07-26

### Changed

- **Documentation sync**: Updated `SYSTEM_SPEC.md`, `IMPLEMENTATION_PLAN.md`, `VALIDATION_CHECKLIST.md`, and `README.md` to match current features.

### Fixed

- **DEF-21**: Added a periodic 10-minute sweep in `server.ts` that purges expired IP entries from `rateLimitStore`, ending unbounded map growth.

## [1.7.0] - 2026-07-25

### Added

- **Rate limiting**: In-memory sliding-window limits (60 req/min global, 15 req/min on AI routes) returning `429`, with a 10-minute sweep of stale keys.
- **Input bounds**: `/api/articles/extract` url <= 2000, `/summarize` text <= 50,000, `/search-news` query <= 200, `/tts` text <= 10,000 characters.
- **Logging**: `logStructured` JSON logs with timestamps, levels, request paths, status codes, and masked stack traces. Failed logins log a server-side warning while clients still receive a generic `401 Invalid username or password`.
- **Startup validation**: `validateEnvironment()` halts if `TOKEN_SECRET` is missing in production and checks that `GEMINI_API_KEY` is present with the expected `AIza` prefix.
- **Metadata**: `index.html` title `"CommuteBrief — Smart Commute Audio Briefings"` and OpenGraph description tags.

### Security

- `.gitignore` now ignores `data/` and `*.db` so user databases and secrets are not committed.

## [1.6.0] - 2026-07-25

### Added

- **Player**: A volume control slider, a playlist rename modal, and a loading skeleton in `HomeDashboard.tsx`.
- **Accessibility**: Dialog semantics (`role="dialog"`, `aria-modal`, `aria-labelledby`) and Escape dismissal across modals, `aria-label`s on icon buttons, and `aria-current="page"` on navigation buttons.
- **Theming**: CSS custom properties (`--bg-primary`, `--bg-gradient-spot`, `--text-primary`, `--glass-bg`, `--glass-border`, `--scrollbar-track`, `--scrollbar-thumb`) on `:root` and `.dark`, with `@custom-variant dark (&:where(.dark, .dark *));` in Tailwind v4.

### Changed

- **Models**: `server.ts` uses `gemini-2.5-flash` for extraction and summarization and `gemini-2.5-flash-preview-tts` for TTS.
- **Server**: `startServer()` no longer binds a port when `NODE_ENV === "test"`. Error responses no longer leak stack traces, and tokens are valid for 7 days.
- **Prompts**: Improved extraction and summarization prompts to reduce hallucination, with safer JSON escaping.
- **Typing**: Replaced remaining `any` annotations in `IntakePanel.tsx` and `ProfilePanel.tsx` with explicit types (`SummaryLength`, `SummaryTone`, `VoiceName`).
- **Playlist behavior**: "Listen Now" replaces the current queue with the playlist's articles before playing.
- **Seek slider**: `PodcastPlayer.tsx` uses `isDragging` and `dragPos` state to avoid jitter and haptic spam while dragging.

### Fixed

- **Sync**: `syncWithServer` data loss, by removing premature snapshotting and merging local and server data atomically.
- **Memory**: `deleteArticle` leak, by removing deleted articles from all playlists and purging `audioElementsCache`.
- **State**: `setPreferences` is now a pure updater, avoiding stale-closure races.
- **Speech and timers**: Speech synthesis seeking, `playPrev` speech playback, and sleep timer interval cleanup.
- **Playback controls**: The 15 s skip is relative to `activePos`.
- **Drag and drop**: Playlist reordering with an active filter (filtered indices map back to original indices), and Firefox drag-and-drop in `QueuePanel.tsx` via `e.dataTransfer.setData`.
- **Dashboard**: `HomeDashboard.tsx` Continue Listening light-theme styling and elapsed-time formatting (`Resume from Xm Ys`).
- **Intake panel**: `IntakePanel.tsx` clears `successMsg` on mode switch and shows a fallback message when grounded search returns no sources.
- **Styling**: Invalid Tailwind classes (`zinc-750`, `zinc-850`, `w-4.5`) and an `as any` cast in `ProfilePanel.tsx`.
- **Search**: Null and type guards in `tokenize`, `scoreArticle`, and `searchAndFilterArticles` to prevent runtime `TypeError`s.
- **Verification**: `npm run lint` (`tsc --noEmit`) and `npm run build` (`vite build && esbuild server.ts`) pass with zero errors.

## [1.5.0] - 2026-07-24

### Changed

- **Strict typing**: Replaced `any` casts in `server.ts` with `GroundingChunk`, `VoiceName`, and `PartWithInlineData`, and in `IntakePanel.tsx` and `ProfilePanel.tsx` with `SummaryLength`, `SummaryTone`, and `VoiceName`. Async error handling uses `unknown` and a shared `getErrorMessage` helper.
- **AppContext**: Added `playArticleRef` to break the circular dependency between `togglePlayPause` and `playArticle`.

### Fixed

- **Error banners**: `clearPlaybackErrorLater` in `AppContext.tsx` auto-dismisses playback and speech errors after 6 seconds and cleans up timers on unmount.
- **Search regex**: Corrected the regex escape syntax in `src/utils/search.ts`.

### Removed

- Unused parameters and variables in `server.ts` (`c`, `d`), and unused imports and state across `PodcastPlayer.tsx`, `PlaylistPanel.tsx`, `ProfilePanel.tsx`, `QueuePanel.tsx`, and `db.ts`.

## [1.4.0] - 2026-07-24

### Changed

- **Search performance**: `searchAndFilterArticles` computes each item's relevance score once before sorting, removing redundant tokenization.
- **IDs**: Article and playlist IDs in `AppContext.tsx` use `crypto.randomUUID()` instead of `Date.now()`, fixing IndexedDB key collisions.
- **Destructive actions**: Confirmation prompts before deleting briefs (`HomeDashboard.tsx`) and playlists (`PlaylistPanel.tsx`).

### Fixed

- **Diagnostics sync pollution**: Added `deleteProgress` to `src/lib/db.ts`, and `runDiagnostics` in `ProfilePanel.tsx` purges temporary test articles and progress entries in a `finally` block before cloud sync.

### Security

- **Path traversal**: Usernames must match `/^[a-z0-9_-]{3,32}$/`, and `/api/sync/save` and `/api/sync/get` check `path.resolve(syncFile).startsWith(path.resolve(DATA_DIR))`.
- **Session tokens**: Documented `TOKEN_SECRET` in `.env.example` and added startup validation in `server.ts`.
- **SSRF**: `/api/articles/extract` checks the URL scheme (`http:`, `https:`) and host (`isPrivateOrInternalHost`) to block loopback, link-local, and RFC 1918/4193 ranges.
- **External links**: Web citation links in `IntakePanel.tsx` include `rel="noopener noreferrer"`.

## [1.3.0] - 2026-07-24

### Added

- **Gemini Search Grounding**: Real-time Google Search Grounding (`{ tools: [{ googleSearch: {} }] }`) with model `gemini-3.6-flash`.
- **Endpoint**: `/api/articles/search-news` returns real-time news summaries with live web citations.
- **Live Search tab** in `IntakePanel` for topic queries, with result cards showing citations, source links, and "Add & Play Audio Now" and "Save to Briefs" actions.
- **Context helper**: `addGroundedArticle` in `AppContext` saves grounded briefs with tags `["Search Grounding", "Live News"]` and source links.

## [1.2.0] - 2026-07-24

### Added

- **Spec-Driven Development framework**: Root `/AGENTS.md` (spec-first workflow, port constraints, error handling, handoff protocols).
- **`/specs/SYSTEM_SPEC.md`**: System purpose, scope, cross-device sync architecture (`Article`, `Playlist`, `UserPreferences`), the authentication model, offline-first sync resolution, acceptance criteria (AC-1 to AC-7), non-goals, and validation protocols.
- **`/specs/IMPLEMENTATION_PLAN.md`**: Mapping of `server.ts`, `AppContext.tsx`, `PodcastPlayer.tsx`, `search.ts`, and `db.ts` to specification criteria, with completion phases.
- **`/specs/VALIDATION_CHECKLIST.md`**: Verification protocol for linting, compilation, feature acceptance, and documentation consistency.
- **`/scripts/verify_and_prepare_push.sh`**: Automated linting, compilation, Git initialization, and staging.
- **README**: A dedicated SDD section referencing the primary spec files.

## [1.1.0] - 2026-07-10

### Added

- **AI narrator voices**: Five voice profiles in Profile/Settings: Calm Narrator (Zephyr), Energetic Host (Kore), Mellow Storyteller (Charon), Crisp Newsreader (Puck), and Bold Anchor (Fenrir), with live voice auditioning from the server-side TTS engine.
- **Playback speed**: A slider from `0.5x` to `2.0x` in `0.05x` steps, quick presets (`0.5x`, `1.0x`, `1.25x`, `1.5x`, `1.75x`, `2.0x`), and a `.no-swipe` wrapper to isolate swipe gesture conflicts.
- **Haptic feedback** via `navigator.vibrate` with support checks: tab navigation (`15ms`), play (`30ms`), pause (`20ms`), track skips (`25ms` double pulse), seeking (`15ms`), speed change (`15ms`), and playback completion (`[40ms, 80ms, 40ms]`).
- **Search engine** (`src/utils/search.ts`): Tokenized, scored matching that weights titles, categories, tags, and authors above summaries, with bonuses for exact multi-term matches.
- **Documentation**: A detailed `/README.md` covering features, voices, haptics, setup, and environment variables.

### Changed

- **Immutability**: `src/types.ts` uses deep read-only types (`readonly tags: readonly string[]`, `readonly articleIds: readonly string[]`, `readonly queue: readonly string[]`, and similar).
- **API types**: Network payload shapes (`SummarizeResponse`, `TTSResponse`, `ApiErrorBody`) are separate from client domain entities.
- **Styling**: Custom design tokens, Space Grotesk/Inter/JetBrains Mono typography, backdrop gradients, glassmorphism panels, and custom scrollbars in `src/index.css`.
- **Performance**: Core state values in `src/context/AppContext.tsx` are memoized with `useMemo`.

### Fixed

- **Temporal dead zone**: A block-scoped variable error in `AppContext.tsx`, fixed with a ref for `playNextInQueue`.
- **API safety**: JSON checking and request parsing moved into helpers (`readJson`, `readMaybeJson`, `readErrorMessage`, `requestJson`), with online-status checks (`isLikelyOnline`) and content-type verification so HTML error pages cannot crash parsing. Network failures are separated from server HTTP validation failures.
- **Stale closures**: Critical runtime values (articles, playback state, connection status, user profile) are held in synchronized refs.
- **Sync races**: Queued overlapping backups using `syncInFlightRef` and `pendingSyncRef`, and replaced interval polling with an event-driven `scheduleSync`.
- **Resource leaks**: Intervals, timeouts, sleep timers, and paused audio elements are cleared on unmount.

## [1.0.0]

### Added

- Single-page application architecture with a custom Express backend and Vite asset bundler on port 3000.
- Commute intake dashboard with custom curation criteria and playlists.
- Queue management and article visual summaries.

[Unreleased]: https://github.com/darshil0/commute-news-audio-ai/compare/v2.0.0...HEAD
[2.0.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.9.4...v2.0.0
[1.9.4]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.9.3...v1.9.4
[1.9.3]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.9.2...v1.9.3
[1.9.2]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.9.1...v1.9.2
[1.9.1]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.9.0...v1.9.1
[1.9.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.8.0...v1.9.0
[1.8.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.7.0...v1.8.0
[1.7.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/darshil0/commute-news-audio-ai/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/darshil0/commute-news-audio-ai/releases/tag/v1.0.0
