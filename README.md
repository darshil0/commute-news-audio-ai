# CommuteBrief: Smart Commute Audio Briefings

[![CI](https://github.com/darshil0/commute-news-audio-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/darshil0/commute-news-audio-ai/actions/workflows/ci.yml)
[![Version](https://img.shields.io/github/package-json/v/darshil0/commute-news-audio-ai?color=blue)](./package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![Node](https://img.shields.io/badge/Node-%E2%89%A522-339933.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19.0-61dafb.svg)](https://react.dev/)

CommuteBrief is a full-stack web application designed to optimize daily commutes. It transforms real-time news search queries, web articles, and custom text into structured, audio-first briefings narrated by customizable AI voice profiles or client-side speech fallbacks.

---

## 🚀 Key Features

### 📡 Real-Time News Search (Gemini Search Grounding)

- **Live Web Grounding**: Search real-time news topics using Gemini Search Grounding (`gemini-4-hydrogen` by default; configurable via `GEMINI_TEXT_MODEL`).
- **Source Citations**: Preview live web citations and original source links alongside the generated summary.
- **Instant Brief Creation**: One-tap action to save grounded briefings to your queue or stream audio immediately.

### 📰 Web URL & Text Intake

- **URL Extraction**: Import news articles and blog posts directly via URL.
- **Text Summarization**: Paste custom text or notes to generate structured commute audio briefs.

### 🎧 Adaptive Audio Player & Playback Controls

- **Custom Audio Controls**: Play, pause, seek, and skip between queued briefings.
- **Fluid Speed Control**: Adjustable speed slider (`0.5x` to `2.0x`) and quick preset buttons (`0.5x`, `1.0x`, `1.25x`, `1.5x`, `1.75x`, `2.0x`).
- **Sleep Timer**: Configurable countdown timer (5m to 60m) that automatically pauses playback when expired.

### 🔊 AI Narrator Voice Profiles

- **5 Distinct Voice Profiles**: Tailored styles including Zephyr (Calm Narrator), Kore (Energetic Host), Charon (Mellow Storyteller), Puck (Crisp Newsreader), and Fenrir (Bold Anchor).
- **Live Audition Preview**: Audition and test each voice profile directly in the settings panel before generating briefs.

### ⌨️ Desktop Keyboard Shortcuts

- **Fast Playback & Navigation**: Use `Space` to play/pause, `N` / `P` for next and previous tracks, `J` / `K` to cycle tabs, and `?` to open the Shortcuts Guide (`Escape` dismisses).
- **Smart Focus Guards**: Shortcuts automatically yield while typing in forms, adjusting interactive buttons/sliders, holding modifier keys, or when dialogs are open.

### 📴 Offline Persistence, Sync & Haptic Feedback

- **IndexedDB Local Engine**: Save articles, playlists, deletion tombstones, and listening history locally with account-isolated storage across sign-ins.
- **Tactile Haptics**: Snappy vibration feedback on tap, skip, and playback completion.

---

## 🛠️ Tech Stack & Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion (`motion/react`), Lucide Icons.
- **Backend**: Express server on Node.js (`server.ts`, default port `3000`, configurable via `PORT`), handling Gemini AI summarization, search grounding, Text-to-Speech proxying, session token authentication (`/api/auth`), and per-user write-locked, revision-checked cross-device sync (`/api/sync`).
- **AI Engine**: `@google/genai` TypeScript SDK (`^3.7.0`) utilizing `gemini-4-hydrogen` with Google Search Grounding tools and `gemini-3.8-flash-lite-tts` (`v1beta` client) for TTS generation. Both model IDs are overridable via environment variables.
- **Persistence & Sync**: Local IndexedDB persistence engine (`src/lib/db.ts`) with persistent deletion tombstones, account-owner isolation, and authenticated REST endpoints (`/api/sync/save`, `/api/sync/get`) validated on both client and server.

---

## ⚡ Quick Start

**Prerequisites:** Node.js **22 or newer** and npm (npm is the project's single supported package manager).

```bash
git clone https://github.com/darshil0/commute-news-audio-ai.git
cd commute-news-audio-ai
npm ci
cp .env.example .env        # then set GEMINI_API_KEY in .env
npm run dev                 # http://localhost:3000
```

`npm run dev` sets `NODE_ENV=development`, so `TOKEN_SECRET` is optional locally (an ephemeral secret is generated, and sessions reset on every restart). Never commit `.env`.

---

## 🔑 Environment Variables

Copy `.env.example` to `.env` and fill in the values. The full set of supported variables:

### Required

| Variable         | Description                                                                                                                                                                                           |
| :--------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY` | Google Gemini API key. Required for AI summarization, search grounding, and TTS. Keep it server-side only; it must never appear in the client bundle (CI enforces this).                               |
| `TOKEN_SECRET`   | Minimum **32-character** secret used to HMAC-sign session tokens. **Required unless `NODE_ENV` is `development` or `test`**; the server refuses to start otherwise with a `FATAL` error.               |

Generate a strong secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### Optional

| Variable                                          | Default                     | Description                                                                                                                      |
| :------------------------------------------------ | :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                        | *(set by npm scripts)*      | `development`, `test`, or `production`. `npm run dev` / `npm test` / `npm start` set it automatically. In `development`, the server enables the Vite dev middleware and relaxes CSP. |
| `PORT`                                            | `3000`                      | TCP port the server listens on.                                                                                                  |
| `DATA_DIR`                                        | `./data`                    | Directory for user accounts and per-user sync snapshots. Must be on persistent storage in production (see Deployment Constraints). |
| `ALLOW_ANON_AI`                                   | `false`                     | When `true`, AI routes may be called without authentication (strict anonymous per-IP rate limits apply).                         |
| `TRUST_PROXY`                                     | `0`                         | Express trust-proxy setting (hop count, CIDR/IP list, or keyword). Leave at `0` unless running behind a reverse proxy you control. |
| `AUTH_TOKEN_TTL_DAYS`                             | `7`                         | Session token lifetime in days.                                                                                                  |
| `MAX_USERS`                                       | `5000`                      | Registration cap (`0` = unlimited).                                                                                              |
| `ALLOWED_FETCH_PORTS`                             | `80,443`                    | Outbound ports permitted for article URL extraction.                                                                             |
| `GEMINI_TEXT_MODEL`                               | `gemini-4-hydrogen`         | Text model for summarization and search grounding. See the model lifecycle note below.                                           |
| `GEMINI_TTS_MODEL`                                | `gemini-3.8-flash-lite-tts` | Text-to-Speech model (`v1beta` client).                                                                                          |
| `GEMINI_THINKING_LEVEL`                           | `LOW`                       | `LOW`, `MEDIUM`, `HIGH`, or `XHIGH`. `MINIMAL` is rejected by `gemini-4-hydrogen` (HTTP 400); other models may differ.           |
| `GLOBAL_RATE_LIMIT_PER_MIN`                       | `60`                        | Global per-IP request limit per minute.                                                                                          |
| `AI_ROUTE_LIMIT_PER_MIN`                          | `15`                        | Per-IP AI route limit per minute.                                                                                                |
| `AI_USER_LIMIT_PER_MIN` / `AI_USER_LIMIT_PER_DAY` | `10` / `200`                | Per-user AI quota per minute / per day.                                                                                          |
| `REGISTER_LIMIT_PER_HOUR`                         | `5`                         | Registrations allowed per IP per hour.                                                                                           |
| `LOG_PII`                                         | `false`                     | When `true`, logs usernames and IPs unredacted. By default they are hashed or truncated.                                         |

> **Model lifecycle:** `gemini-4-hydrogen` is a short-term GA release with a minimum 45-day retirement notice. Pin your model via `GEMINI_TEXT_MODEL`, watch Google's deprecation announcements, and re-test before switching.

### Troubleshooting startup

If the server exits with `FATAL: TOKEN_SECRET environment variable (minimum 32 characters) must be set unless NODE_ENV is 'development' or 'test'`, either set a 32+ character `TOKEN_SECRET` in `.env` (or the process environment) or run `npm run dev` for local development.

---

## 🌐 API Overview

The authoritative contract (schemas, error codes, limits) lives in [`specs/SYSTEM_SPEC.md`](./specs/SYSTEM_SPEC.md). Summary:

| Method | Path                        | Auth                             | Description                                                                 |
| :----- | :-------------------------- | :------------------------------- | :-------------------------------------------------------------------------- |
| `GET`  | `/healthz`                  | None                             | Liveness/readiness check (also used by the CI smoke test).                  |
| `POST` | `/api/auth/register`        | None (rate-limited)              | Create an account and receive a session token.                              |
| `POST` | `/api/auth/login`           | None (rate-limited)              | Authenticate and receive a session token.                                   |
| `GET`  | `/api/sync/get`             | Bearer token                     | Download the account's sync snapshot.                                       |
| `POST` | `/api/sync/save`            | Bearer token                     | Upload a sync snapshot; a stale revision is rejected with `409`.            |
| `POST` | `/api/articles/extract`     | Bearer token (or `ALLOW_ANON_AI`) | SSRF-safe URL fetch and summarization.                                      |
| `POST` | `/api/articles/summarize`   | Bearer token (or `ALLOW_ANON_AI`) | Summarize pasted text.                                                      |
| `POST` | `/api/articles/search-news` | Bearer token (or `ALLOW_ANON_AI`) | Real-time news via Search Grounding.                                        |
| `POST` | `/api/articles/tts`         | Bearer token (or `ALLOW_ANON_AI`) | Text-to-Speech via the configured TTS model.                                |

Authentication failures return `401`; quota and rate-limit violations return `429` with a `Retry-After` header. AI routes report upstream failures explicitly rather than returning placeholder content.

---

## 📚 Documentation Map

This repository follows **Spec-Driven Development (SDD)** principles where specs serve as the source of truth. The complete documentation structure is organized as follows:

| Document                                                                     | Description                                 | Key Focus Areas                                                                      |
| :--------------------------------------------------------------------------- | :------------------------------------------ | :----------------------------------------------------------------------------------- |
| **[`AGENTS.md`](./AGENTS.md)**                                               | Spec-Driven Development rules & constraints | SDD lifecycle, ambiguity protocols (`[NEEDS CLARIFICATION]`), system rules           |
| **[`specs/SYSTEM_SPEC.md`](./specs/SYSTEM_SPEC.md)**                         | Master System Specification                 | System scope, Express sync schema, auth security, user stories, acceptance criteria  |
| **[`specs/IMPLEMENTATION_PLAN.md`](./specs/IMPLEMENTATION_PLAN.md)**         | Architecture Mapping & Roadmap              | Component mapping, completed roadmap phases, defect tracking catalog                 |
| **[`specs/VALIDATION_CHECKLIST.md`](./specs/VALIDATION_CHECKLIST.md)**       | Verification & QA Protocol                  | Type safety, production build validation, feature AC checks, defect verifications    |
| **[`specs/CODEBASE_AUDIT_FOLLOWUP.md`](./specs/CODEBASE_AUDIT_FOLLOWUP.md)** | Audit Follow-Up Resolution Log              | Audit remediation status and verification record                                     |
| **[`walkthrough.md`](./walkthrough.md)**                                     | Safeguards & Verification Walkthrough       | End-to-end verification traces for URL extraction, sync locking, and session auth    |
| **[`CHANGELOG.md`](./CHANGELOG.md)**                                         | Release & Version History                   | Version release notes following [Keep a Changelog](https://keepachangelog.com/)      |
| **[`HANDOFF_LOG.md`](./HANDOFF_LOG.md)**                                     | Agent Handoff & Audit Logs                  | Engineering audits, visual layout verifications, and context handoff logs            |
| **[`LICENSE`](./LICENSE)**                                                   | Open-source MIT License                     | Project license terms and permissions                                                |

---

## 📋 Specification & Maintenance

CommuteBrief adheres to strict **Spec-Driven Development (SDD)** principles. Maintenance and quality assurance protocols ensure high code quality, security, and stability:

- **System Specification**: Functional requirements, user stories, API endpoints (`/api/sync/*`, `/api/auth/*`, `/api/articles/*`), and data models (`Article`, `Playlist`, `PlaybackProgress`, `TombstoneRecord`, `UserPreferences`, `SyncData`) are defined in [`specs/SYSTEM_SPEC.md`](./specs/SYSTEM_SPEC.md).
- **Type Safety & Test Verification**: All contributions must pass type checking (`npm run lint` / `tsc --noEmit`), the unit tests and Express SIT verification (`npm test`, covering `src/**/*.test.ts`, `scripts/**/*.test.ts` and `scripts/sit_verify.ts`), and production bundling (`npm run build`). CI enforces all of these on every push and pull request.
- **Safety & Input Boundaries**:
  - Article URL extraction fails closed on unresolvable DNS lookups, pins validated public IP connections, re-checks every redirect, restricts outbound ports (`ALLOWED_FETCH_PORTS`), and rejects private, loopback, link-local and other reserved address ranges.
  - Sync endpoints enforce username allowlists (`/^[a-z0-9_-]{3,32}$/`), signed expiring session tokens, per-user sync write locks, and client/server schema checks.
  - AI routes require authentication (unless `ALLOW_ANON_AI=true`) and are protected by per-IP and per-user rate limits.
  - API responses are sent with `Cache-Control: no-store`; logs redact usernames and IPs unless `LOG_PII=true`.
- **Defect & Regression Prevention**: Ongoing maintenance items, including persistent tombstone reconciliation, account store isolation, audio cache cleanup, and speech synthesis seeking/speed updates, are verified against [`specs/VALIDATION_CHECKLIST.md`](./specs/VALIDATION_CHECKLIST.md) and tracked in [`specs/IMPLEMENTATION_PLAN.md`](./specs/IMPLEMENTATION_PLAN.md).

---

## ⚙️ Development & Build Commands

```bash
# Install dependencies (lockfile-exact)
npm ci

# Start development server (sets NODE_ENV=development)
npm run dev

# Run TypeScript linting check
npm run lint

# Run unit & Express SIT verification tests (sets NODE_ENV=test)
npm test

# Format codebase with Prettier
npm run format

# Build for production (web bundle in dist/ and server bundle dist/server.cjs)
npm run build

# Scan the built client bundle for leaked secrets (run after build)
npm run check:secrets

# Start production server (sets NODE_ENV=production; requires a prior build)
npm run start

# Remove build output
npm run clean
```

Running in production requires `GEMINI_API_KEY` and a 32+ character `TOKEN_SECRET`, supplied via `.env` or the process environment.

---

## 🚢 Deployment Constraints

CommuteBrief currently stores accounts and sync snapshots as files under `DATA_DIR`, and keeps its sync locks and rate-limit counters in process memory. This has direct operational consequences:

- **Single instance only.** Running multiple replicas will corrupt or lose data and make rate limits and sync locks ineffective, because they do not coordinate across processes.
- **Persistent storage required.** Mount `DATA_DIR` on a persistent volume. Ephemeral container filesystems and most serverless platforms will lose all accounts and sync data on restart or redeploy. Back up `DATA_DIR` regularly.
- **Stable secrets.** Provide the same `TOKEN_SECRET` across restarts, or all sessions are invalidated.
- **Reverse proxy.** If deployed behind a proxy or load balancer, set `TRUST_PROXY` to the exact number of trusted hops (or its CIDR range). An incorrect value lets clients spoof their IP and bypass per-IP rate limits. Terminate TLS at the proxy.
- **Health checks.** Use `GET /healthz` for liveness and readiness probes.

Migrating persistence to a database (for example SQLite or PostgreSQL) is the recommended path to horizontal scaling and is not yet implemented.

---

## 🤖 Continuous Integration

The GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every push and pull request to `main` and executes, in order:

| Step       | Command                        | Purpose                                                                                                                                         |
| :--------- | :----------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| Install    | `npm ci`                       | Clean, lockfile-exact dependency install on Node.js 22                                                                                          |
| Type check | `npm run lint`                 | Full TypeScript verification with zero errors                                                                                                   |
| Tests      | `npm test`                     | Unit tests plus the Express server integration suite                                                                                            |
| Build      | `npm run build`                | Production web bundle (`dist/`) and server bundle (`dist/server.cjs`)                                                                           |
| Secret scan | `npm run check:secrets`       | Scans `dist/` for leaked API key literals or server env identifiers in client bundles                                                           |
| Audit      | `npm audit --audit-level=high` | Fails on any known high or critical dependency vulnerability                                                                                    |
| Smoke test | *inline script*                | Boots the built server in a clean directory: verifies it **refuses to start without `TOKEN_SECRET`**, then starts with `NODE_ENV=production` and a 32+ char secret and confirms `/healthz` and the SPA index page respond |

The smoke test exercises production startup behavior: the server intentionally fails fast when `NODE_ENV` is not `development`/`test` and `TOKEN_SECRET` is missing or shorter than 32 characters. Set these in `.env` (see Environment Variables above) when running outside CI.

---

## 📄 License

This project is licensed under the [MIT License](./LICENSE).

### Licensing notes

Some files that originate from the Google AI Studio repository template carry `SPDX-License-Identifier: Apache-2.0` headers. Those headers are intentionally preserved and apply to the files that carry them; the rest of the repository is MIT. To list the affected files:

```bash
grep -rl "Apache-2.0" --exclude-dir=node_modules --exclude-dir=dist .
```

Maintainers should confirm the intended licensing of these files. This note is informational and not legal advice.
