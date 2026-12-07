# CommuteBrief: Smart Commute Audio Briefings

[![CI](https://github.com/darshil0/commute-news-audio-ai/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/darshil0/commute-news-audio-ai/actions/workflows/ci.yml)
[![Version](https://img.shields.io/github/package-json/v/darshil0/commute-news-audio-ai?color=blue)](./package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fdarshil0%2Fcommute-news-audio-ai%2Fmain%2Fpackage.json&query=%24.engines.node&label=node&color=339933)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/github/package-json/dependency-version/darshil0/commute-news-audio-ai/dev/typescript?label=TypeScript&color=3178c6)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/github/package-json/dependency-version/darshil0/commute-news-audio-ai/react?label=React&color=61dafb)](https://react.dev/)

CommuteBrief turns news searches, web articles, and pasted text into short audio briefings for your commute. Narration comes from selectable AI voices, with a client-side speech fallback.

---

## 🚀 Key Features

### 📡 Real-Time News Search (Gemini Search Grounding)

- **Live web grounding**: Search current news with Gemini Search Grounding. The default text model is set by `GEMINI_TEXT_MODEL` (see [Environment Variables](#-environment-variables)).
- **Source citations**: View live citations and original links next to each summary. Only `http`/`https` links are shown.
- **Instant brief creation**: Save a grounded briefing to your queue or stream it immediately.

### 📰 Web URL & Text Intake

- **URL extraction**: Import articles and blog posts by URL. If the page cannot be fetched, the API returns an error. It only falls back to a web-search summary when the request opts in, and the UI then labels the result "Summarized from web search, not from the page itself".
- **Text summarization**: Paste text or notes to generate a structured brief.

### 🎧 Adaptive Audio Player

- **Controls**: Play, pause, seek, and skip between queued briefings.
- **Speed**: Slider from `0.5x` to `2.0x` plus presets (`0.5x`, `1.0x`, `1.25x`, `1.5x`, `1.75x`, `2.0x`).
- **Sleep timer**: 5 to 60 minutes, then playback pauses automatically.

### 🔊 AI Narrator Voice Profiles

- **Five voices**: Zephyr (Calm Narrator), Kore (Energetic Host), Charon (Mellow Storyteller), Puck (Crisp Newsreader), and Fenrir (Bold Anchor).
- **Live audition**: Preview each voice in settings before generating briefs.

### ⌨️ Desktop Keyboard Shortcuts

- `Space` play/pause, `N` / `P` next/previous track, `J` / `K` cycle tabs, `?` opens the Shortcuts Guide, `Escape` closes it.
- Shortcuts pause while you type in forms, use sliders or buttons, hold modifier keys, or have a dialog open.

### 📴 Offline Persistence, Sync & Haptics

- **IndexedDB storage**: Articles, playlists, deletion tombstones, and listening history are stored locally, isolated per account.
- **Cross-device sync**: Revision-checked sync (see [Sync behavior](#sync-behavior)).
- **Haptics**: Vibration feedback on tap, skip, and playback completion.

---

## 🛠️ Tech Stack & Architecture

- **Frontend**: React, TypeScript, Vite, Tailwind CSS v4, Framer Motion (`motion/react`), Lucide Icons.
- **Backend**: Express on Node.js (`server.ts`, port `3000` by default). It handles Gemini summarization, search grounding, TTS proxying, token authentication (`/api/auth`), and cross-device sync (`/api/sync`).
- **AI**: `@google/genai` SDK with Google Search Grounding for text and a configurable TTS model (`v1beta` client). Both model IDs come from environment variables. Exact dependency versions are in `package.json`.
- **Persistence**: Browser IndexedDB (`src/lib/db.ts`) plus file-based server storage under `DATA_DIR`.

---

## ⚡ Quick Start

**Prerequisites:** Node.js 22 or newer and npm (the only supported package manager).

```bash
git clone https://github.com/darshil0/commute-news-audio-ai.git
cd commute-news-audio-ai
npm ci
cp .env.example .env        # then set GEMINI_API_KEY in .env
npm run dev                 # http://localhost:3000
```

`npm run dev` sets `NODE_ENV=development`, so `TOKEN_SECRET` is optional locally. An ephemeral secret is generated, and all sessions reset on every restart. Never commit `.env`.

---

## 🔑 Environment Variables

Copy `.env.example` to `.env`. The same variables are listed there with comments.

### Required

| Variable         | Description |
| :--------------- | :---------- |
| `GEMINI_API_KEY` | Google Gemini API key for summarization, search grounding, and TTS. Server-side only. `npm run check:secrets` fails if it appears in `dist/`. |
| `TOKEN_SECRET`   | Secret of at least **32 characters** used to HMAC-sign session tokens. Required unless `NODE_ENV` is `development` or `test`. The server refuses to start without it. |

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### Optional

| Variable | Default | Description |
| :------- | :------ | :---------- |
| `NODE_ENV` | set by npm scripts | `development`, `test`, or `production`. `npm run dev`, `npm test`, and `npm start` set it for you. Development enables Vite middleware and disables CSP. |
| `PORT` | `3000` | Listening port. |
| `DATA_DIR` | `./data` | Accounts and sync snapshots. Needs persistent storage in production. |
| `ALLOW_ANON_AI` | `false` | If `true`, AI routes accept unauthenticated calls under stricter per-IP limits (5/min, 30/day). |
| `TRUST_PROXY` | `0` | Integer hop count, or a CIDR/IP list or keyword. `0` trusts no proxy. |
| `AUTH_TOKEN_TTL_DAYS` | `7` | Session token lifetime. |
| `MAX_USERS` | `5000` | Registration cap (`0` = unlimited). |
| `ALLOWED_FETCH_PORTS` | `80,443` | Outbound ports allowed for URL extraction. |
| `GEMINI_TEXT_MODEL` | `gemini-4-hydrogen` | Text model. See the lifecycle note below. |
| `GEMINI_TTS_MODEL` | `gemini-3.8-flash-lite-tts` | TTS model. |
| `GEMINI_THINKING_LEVEL` | `low` | Thinking level applied to summarize and search calls. Case-insensitive (`LOW`, `MEDIUM`, `HIGH`, or `XHIGH` on `gemini-4-neon`/`gemini-4-hydrogen`; `MINIMAL` upgrades to `LOW` on `gemini-4-*`). Validated by `sanitizeThinkingLevelForModel` in `server.ts`. |
| `GLOBAL_RATE_LIMIT_PER_MIN` | `60` | Global per-IP limit per minute. |
| `AI_ROUTE_LIMIT_PER_MIN` | `15` | Per-IP AI route limit per minute. |
| `AI_USER_LIMIT_PER_MIN` / `AI_USER_LIMIT_PER_DAY` | `10` / `200` | Per-user AI quotas. |
| `REGISTER_LIMIT_PER_HOUR` | `5` | Registrations per IP per hour. |
| `LOG_PII` | `false` | If `true`, logs raw usernames and full IPs. |

> **Model lifecycle:** `gemini-4-hydrogen` is a short-term GA model with a minimum 45-day retirement notice. Pin it through `GEMINI_TEXT_MODEL`, watch Google's deprecation announcements, and re-test before switching.

### Troubleshooting startup

If the server exits with `FATAL: TOKEN_SECRET ... must be set unless NODE_ENV is 'development' or 'test'`, set a 32+ character `TOKEN_SECRET` in `.env` or the process environment, or use `npm run dev` locally.

---

## 🌐 API Overview

The full contract (schemas, error codes, limits) is in [`specs/SYSTEM_SPEC.md`](./specs/SYSTEM_SPEC.md).

| Method | Path | Auth | Description |
| :----- | :--- | :--- | :---------- |
| `GET` | `/healthz` | None | Returns `200` when `storage.checkHealth()` succeeds (`DATA_DIR` readable/writable), or `503` when unavailable. |
| `POST` | `/api/auth/register` | None (rate-limited) | Create an account and receive a token. |
| `POST` | `/api/auth/login` | None (rate-limited) | Authenticate and receive a token. |
| `POST` | `/api/auth/change-password` | Bearer | Verify the current password, set a new one, invalidate old tokens, and return a new token. |
| `POST` | `/api/auth/logout-all` | Bearer | Invalidate all existing tokens for the account. |
| `DELETE` | `/api/auth/account` | Bearer + password | Delete the account and its sync data. |
| `GET` | `/api/sync/get` | Bearer | Download the sync snapshot and its `rev`. |
| `POST` | `/api/sync/save` | Bearer | Upload a snapshot with `baseRev`. A stale revision returns `409`. |
| `POST` | `/api/articles/extract` | Bearer (or `ALLOW_ANON_AI`) | SSRF-safe URL fetch and summary. |
| `POST` | `/api/articles/summarize` | Bearer (or `ALLOW_ANON_AI`) | Summarize pasted text. |
| `POST` | `/api/articles/search-news` | Bearer (or `ALLOW_ANON_AI`) | News via Search Grounding. |
| `POST` | `/api/articles/tts` | Bearer (or `ALLOW_ANON_AI`) | Text-to-Speech. |

### Status and error codes

| Status | Code | Meaning |
| :----- | :--- | :------ |
| 400 | n/a | Invalid input, including blocked URLs. |
| 401 | n/a | Missing, expired, or revoked token (`WWW-Authenticate: Bearer`). |
| 409 | `SYNC_CONFLICT` | Stale `baseRev`. The body includes `serverRev` and `snapshot`. |
| 413 | n/a | Body over the route limit. |
| 429 | n/a | Rate or quota limit, with `Retry-After`. |
| 502 | `FETCH_FAILED`, `UNSUPPORTED_CONTENT_TYPE`, `MODEL_OUTPUT_INVALID` | Upstream fetch or model failure. |
| 503 | n/a | Gemini unavailable after retries, with `Retry-After`. |

Error bodies have the form `{ error, code, requestId }`. 5xx responses never include internal details. Successful `extract` responses include `source: "fetched" | "grounded"`.

### Body limits

| Route | Limit |
| :---- | :---- |
| `/api/auth/*`, `/api/articles/extract`, `/api/articles/search-news` | 16 KB |
| `/api/articles/tts` | 64 KB |
| `/api/articles/summarize` | 1 MB |
| `/api/sync/save` | 10 MB (parsed only after authentication) |

---

## 🔒 Security Model

- **Accounts**: Usernames match `/^[a-z0-9_-]{3,32}$/`. The reserved names `__proto__`, `constructor`, and `prototype` are rejected.
- **Passwords**: Hashed with a salted, async key-derivation function. Parameters are stored per user, and older hashes are upgraded on the next successful login.
- **Tokens**: HMAC-signed, expiring, and bound to a per-user token version. Changing the password or calling `logout-all` invalidates every earlier token.
- **URL extraction**: DNS failures are treated as errors. Validated public IPs are pinned, every redirect is re-checked, private, loopback, link-local, and reserved ranges (including IPv4-mapped IPv6) are blocked, and only `ALLOWED_FETCH_PORTS` are allowed. URLs with embedded credentials are rejected.
- **Prompt handling**: Fetched and pasted text is treated as untrusted data and kept out of system instructions.
- **Headers**: `helmet` with a strict CSP in production, and `Cache-Control: no-store` on all `/api` responses.
- **Logging**: Every request has an `X-Request-Id`. Usernames are logged as short hashes and IPs are truncated unless `LOG_PII=true`. Keep logs only as long as you need them for operations, and set that retention in your hosting platform.
- **Client**: Where the session token is stored is documented in `specs/SYSTEM_SPEC.md`. No secrets are shipped in the client bundle.

### Sync behavior

- Each snapshot has a revision. Clients send `baseRev` on save. On `409`, the client merges using the existing tombstone rules and retries once.
- Deletion tombstones older than 90 days are dropped, and at most 1000 are kept per list on both client and server (`pruneSyncTombstones`). A device offline for longer than 90 days may not receive older deletions.
- Only validated fields are stored. Unknown fields are discarded.

---

## 🚢 Deployment Constraints

Accounts and sync snapshots are files under `DATA_DIR`. Sync locks and rate-limit counters live in process memory.

- **Single instance only.** Multiple replicas can lose data, and locks and limits don't coordinate between them.
- **Persistent storage required.** Mount `DATA_DIR` on a persistent volume and back it up. Ephemeral filesystems and most serverless platforms lose data on restart.
- **Stable secrets.** Reuse the same `TOKEN_SECRET`, or every session is invalidated.
- **Reverse proxy.** Set `TRUST_PROXY` to the exact number of trusted hops or their CIDR range. A wrong value lets clients spoof IPs and bypass per-IP limits. Terminate TLS at the proxy.
- **Health checks.** Use `GET /healthz`.
- **Production install.** The production server needs only `dist/` and production dependencies (`npm ci --omit=dev`).

Moving to SQLite or PostgreSQL is the recommended path to horizontal scaling and is not implemented yet.

---

## ⬆️ Upgrading to 2.0

- **Sessions**: Old-format tokens are rejected. Users must sign in again.
- **Auth status**: Authentication failures now return `401` instead of `403`.
- **Sync**: `POST /api/sync/save` requires `baseRev`. Clients on older versions will receive `409` or `400` until updated.
- **Password hashes**: Upgraded automatically on each user's next successful login.
- **Local data**: IndexedDB data stays in place. The client keeps a `lastKnownRev` per account.

See [`CHANGELOG.md`](./CHANGELOG.md) for the full list.

---

## ⚙️ Development & Build Commands

```bash
npm ci                 # lockfile-exact install
npm run dev            # development server (NODE_ENV=development)
npm run lint           # TypeScript check (tsc --noEmit)
npm test               # unit tests + Express SIT (NODE_ENV=test)
npm run build          # dist/ (web) and dist/server.cjs (server)
npm run check:secrets  # scan dist/ for leaked secrets (run after build)
npm run start          # production server (NODE_ENV=production; build first)
```

Check `package.json` for any additional scripts, such as `format` or `clean`.

Production needs `GEMINI_API_KEY` and a 32+ character `TOKEN_SECRET`, from `.env` or the process environment.

---

## 🤖 Continuous Integration

`.github/workflows/ci.yml` runs on every push and pull request:

| Step | Command | Purpose |
| :--- | :------ | :------ |
| Install | `npm ci` | Lockfile-exact install on Node.js 22 |
| Type check | `npm run lint` | TypeScript verification |
| Tests | `npm test` | Unit tests and Express integration suite |
| Build | `npm run build` | Web and server bundles |
| Secret scan | `npm run check:secrets` | Fails if `dist/` contains `GEMINI_API_KEY` or an `AIza…` key pattern |
| Audit | `npm audit --audit-level=high` | CI gate failing on high/critical vulnerabilities; both `npm audit` and `npm audit --omit=dev` report `0` vulnerabilities across all severity levels (`package-lock.json` pins `express@4.22.3` / `qs@6.16.2`) |
| Smoke test | production smoke script | In a clean directory with production dependencies only, confirms the server refuses to start without `TOKEN_SECRET`, then starts with one and serves `/healthz` and the index page |

---

## 📚 Documentation Map

This project follows Spec-Driven Development: the specs are the source of truth.

| Document | Description |
| :------- | :---------- |
| [`AGENTS.md`](./AGENTS.md) | SDD rules, ambiguity protocol (`[NEEDS-CLARIFICATION]`), system rules |
| [`specs/SYSTEM_SPEC.md`](./specs/SYSTEM_SPEC.md) | Endpoints, schemas, error codes, auth, acceptance criteria |
| [`specs/IMPLEMENTATION_PLAN.md`](./specs/IMPLEMENTATION_PLAN.md) | Architecture mapping, roadmap, defect catalog (ID, status, test) |
| [`specs/VALIDATION_CHECKLIST.md`](./specs/VALIDATION_CHECKLIST.md) | Verification and QA protocol |
| [`specs/CODEBASE_AUDIT_FOLLOWUP.md`](./specs/CODEBASE_AUDIT_FOLLOWUP.md) | Audit remediation log |
| [`walkthrough.md`](./walkthrough.md) | Verification traces for extraction, sync locking, and auth |
| [`CHANGELOG.md`](./CHANGELOG.md) | Release history ([Keep a Changelog](https://keepachangelog.com/)) |
| [`HANDOFF_LOG.md`](./HANDOFF_LOG.md) | Engineering audits and handoff notes, including items needing human review |

All contributions must pass `npm run lint`, `npm test`, and `npm run build`. CI enforces this.

---

## 📄 License

CommuteBrief is licensed under the [MIT License](./LICENSE).

### Licensing notes

Files that originate from the Google AI Studio template carry `SPDX-License-Identifier: Apache-2.0` headers. These headers are preserved on purpose and apply to those files only. Everything else is MIT. To list the affected files:

```bash
grep -rnl --exclude="*.md" "SPDX-License-Identifier: Apache-2.0" . --exclude-dir=node_modules --exclude-dir=dist
```

Affected files: `scripts/check_bundle_secrets.ts`, `scripts/sit_verify.ts`, `server.ts`, `src/App.tsx`, `src/components/HomeDashboard.tsx`, `src/components/IntakePanel.tsx`, `src/components/PlaylistPanel.tsx`, `src/components/PodcastPlayer.tsx`, `src/components/ProfilePanel.tsx`, `src/components/QueuePanel.tsx`, `src/context/AppContext.tsx`, `src/hooks/useKeyboardShortcuts.ts`, `src/lib/api.ts`, `src/lib/db.ts`, `src/main.tsx`, `src/types.ts`, `src/utils/search.test.ts`, `src/utils/search.ts`.

A maintainer should confirm the intended licensing of these files. This note is informational and not legal advice.
