# CommuteBrief: Smart Commute Audio Briefings

[![Build Status](https://img.shields.io/badge/build-passing-brightgreen.svg)](#)
[![Version](https://img.shields.io/badge/version-v2.0.0-blue.svg)](./package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg)](./LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19.0-61dafb.svg)](https://react.dev/)

CommuteBrief is a full-stack web application designed to optimize daily commutes. It transforms real-time news search queries, web articles, and custom text into structured, audio-first briefings narrated by customizable AI voice profiles or client-side speech fallbacks.

---

## 🚀 Key Features

### 📡 Real-Time News Search (Gemini Search Grounding)

- **Live Web Grounding**: Search real-time news topics using Gemini Search Grounding (`gemini-4-hydrogen`).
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
- **Backend**: Express server running on Node.js on port `3000` (`server.ts`), handling Gemini AI summarization, search grounding, Text-to-Speech proxying, session token authentication (`/api/auth`), and lock-serialized cross-device sync (`/api/sync`).
- **AI Engine**: `@google/genai` TypeScript SDK (`^3.7.0`) utilizing `gemini-4-hydrogen` with Google Search Grounding tools and `gemini-3.8-flash-lite-tts` (`v1beta` client) for TTS generation.
- **Persistence & Sync**: Local IndexedDB persistence engine (`src/lib/db.ts`) with persistent deletion tombstones, account-owner isolation, and authenticated REST endpoints (`/api/sync/save`, `/api/sync/get`) validated on both client and server.

---

## 🔑 Environment Variables

Copy `.env.example` to `.env` and fill in the values. The full set of supported variables:

### Required

| Variable       | Description                                                                                                    |
| :------------- | :------------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY` | Google Gemini API key. Required for AI summarization, search grounding, and TTS. AI routes return `503` without it. |
| `TOKEN_SECRET`   | Minimum **32-character** secret used to HMAC-sign session tokens. **Required unless `NODE_ENV` is `development` or `test`** — the server refuses to start otherwise with a `FATAL` error. |

### Optional

| Variable                  | Default            | Description                                                        |
| :------------------------ | :----------------- | :----------------------------------------------------------------- |
| `NODE_ENV`                | *(unset)*          | `development`, `test`, or `production`. In `development`, the server enables the Vite dev middleware and relaxes CSP. |
| `PORT`                    | `3000`             | TCP port the server listens on.                                    |
| `DATA_DIR`                | `./data`           | Directory for user accounts and per-user sync snapshots.           |
| `ALLOW_ANON_AI`           | `false`            | When `true`, AI routes may be called without authentication (strict anonymous rate limits apply). |
| `TRUST_PROXY`             | `0`                | Express trust-proxy setting (hops, CIDR/IP list, or keyword) behind reverse proxies. |
| `AUTH_TOKEN_TTL_DAYS`     | `7`                | Session token lifetime in days.                                    |
| `MAX_USERS`               | `5000`             | Registration cap.                                                  |
| `ALLOWED_FETCH_PORTS`     | `80,443`           | Outbound ports permitted for article URL extraction.               |
| `GEMINI_TEXT_MODEL`       | `gemini-4-hydrogen`| Text model for summarization and search grounding.                 |
| `GEMINI_TTS_MODEL`        | `gemini-3.8-flash-lite-tts` | Text-to-Speech model (`v1beta` client).                   |
| `GEMINI_THINKING_LEVEL`   | `LOW`              | `MINIMAL`, `LOW`, `MEDIUM`, `HIGH`, or `XHIGH`.                    |
| `GLOBAL_RATE_LIMIT_PER_MIN` | `60`             | Global per-IP request limit per minute.                            |
| `AI_ROUTE_LIMIT_PER_MIN`  | `15`               | Per-IP AI route limit per minute.                                  |
| `AI_USER_LIMIT_PER_MIN` / `AI_USER_LIMIT_PER_DAY` | `10` / `200` | Per-user AI quota per minute / per day.                 |
| `REGISTER_LIMIT_PER_HOUR` | `5`                | Registrations allowed per IP per hour.                             |
| `LOG_PII`                 | `false`            | When `true`, logs usernames and IPs unredacted.                    |

### Troubleshooting startup

If the server exits with `FATAL: TOKEN_SECRET environment variable (minimum 32 characters) must be set unless NODE_ENV is 'development' or 'test'`, either set a 32+ character `TOKEN_SECRET` in `.env` or set `NODE_ENV=development` for local development.

---

## 📚 Documentation Map

This repository follows **Spec-Driven Development (SDD)** principles where specs serve as the source of truth. The complete documentation structure is organized as follows:

| Document                                                               | Description                                 | Key Focus Areas                                                                                 |
| :--------------------------------------------------------------------- | :------------------------------------------ | :---------------------------------------------------------------------------------------------- |
| **[`AGENTS.md`](./AGENTS.md)**                                         | Spec-Driven Development rules & constraints | SDD lifecycle, ambiguity protocols (`[NEEDS CLARIFICATION]`), system rules                      |
| **[`specs/SYSTEM_SPEC.md`](./specs/SYSTEM_SPEC.md)**                   | Master System Specification                 | System scope, Express sync schema, auth security, user stories, acceptance criteria             |
| **[`specs/IMPLEMENTATION_PLAN.md`](./specs/IMPLEMENTATION_PLAN.md)** | Architecture Mapping & Roadmap | Component mapping, completed roadmap phases (1–11), defect tracking catalog |
| **[`specs/VALIDATION_CHECKLIST.md`](./specs/VALIDATION_CHECKLIST.md)** | Verification & QA Protocol | Type safety, production build validation, feature AC checks, defect verifications |
| **[`specs/CODEBASE_AUDIT_FOLLOWUP.md`](./specs/CODEBASE_AUDIT_FOLLOWUP.md)** | Audit Follow-Up Resolution Log | Audit remediation status and verification record |
| **[`walkthrough.md`](./walkthrough.md)** | Safeguards & Verification Walkthrough | End-to-end verification traces for URL extraction, sync locking, and session auth |
| **[`CHANGELOG.md`](./CHANGELOG.md)** | Release & Version History | Version release notes following standard [Keep a Changelog](https://keepachangelog.com/) format |
| **[`HANDOFF_LOG.md`](./HANDOFF_LOG.md)** | Agent Handoff & Audit Logs | Engineering audits, visual layout verifications, and context handoff logs |
| **[`LICENSE`](./LICENSE)** | Open-source MIT License | Project license terms and permissions |

---

## 📋 Specification & Maintenance

CommuteBrief adheres to strict **Spec-Driven Development (SDD)** principles. Maintenance and quality assurance protocols ensure high code quality, security, and stability:

- **System Specification**: Functional requirements, user stories, API endpoints (`/api/sync/*`, `/api/auth/*`, `/api/articles/*`), and data models (`Article`, `Playlist`, `PlaybackProgress`, `TombstoneRecord`, `UserPreferences`, `SyncData`) are defined in [`specs/SYSTEM_SPEC.md`](./specs/SYSTEM_SPEC.md).
- **Type Safety & Test Verification**: All contributions must pass continuous type checking (`npm run lint` / `tsc --noEmit`), unit + Express SIT verification (`npm test` covering `src/utils/search.test.ts` and `scripts/sit_verify.ts`), and production bundling (`npm run build`).
- **Safety & Input Boundaries**: Article URL extraction fails closed on unresolvable DNS lookups, pins validated public IP connections, and re-checks redirects; sync endpoints enforce username allowlists (`/^[a-z0-9_-]{3,32}$/`), HMAC-signed session tokens, per-user sync write locks, and client/server schema checks.
- **Defect & Regression Prevention**: Ongoing maintenance items, including persistent tombstone reconciliation, account store isolation, audio cache cleanup, and speech synthesis seeking/speed updates, are verified against [`specs/VALIDATION_CHECKLIST.md`](./specs/VALIDATION_CHECKLIST.md) and tracked in [`specs/IMPLEMENTATION_PLAN.md`](./specs/IMPLEMENTATION_PLAN.md).

---

## ⚙️ Development & Build Commands

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Run TypeScript linting check
npm run lint

# Run unit & Express SIT verification tests
npm test

# Format codebase with Prettier
npm run format

# Build for production
npm run build

# Start production server
npm run start
```

---

## 🤖 Continuous Integration

The GitHub Actions workflow (`.github/workflows/ci.yml`) runs on every push and pull request to `main` and executes, in order:

| Step | Command | Purpose |
| :--- | :--- | :--- |
| Install | `npm ci` | Clean, lockfile-exact dependency install on Node.js 22 |
| Type check | `npm run lint` | Full TypeScript verification with zero errors |
| Tests | `npm test` | 17 unit tests plus the Express server integration suite |
| Build | `npm run build` | Production web bundle (`dist/`) and server bundle (`dist/server.cjs`) |
| Secret scan | `npm run check:secrets` | Scans `dist/` for leaked API key literals or server env identifiers in client bundles |
| Audit | `npm audit --audit-level=high` | Fails on any known high or critical dependency vulnerability |
| Smoke test | *inline script* | Boots the built server in a clean directory: verifies it **refuses to start without `TOKEN_SECRET`**, then starts with `NODE_ENV=production` and a 32+ char secret and confirms `/healthz` and the SPA index page respond |

Note: the CI smoke test exercises the production startup behavior — the server intentionally fails fast when `NODE_ENV` is not `development`/`test` and `TOKEN_SECRET` is missing or shorter than 32 characters. Set these in `.env` (see Environment Variables above) when running outside CI.

---

## 📄 License

This project is licensed under the [License](LICENSE).


