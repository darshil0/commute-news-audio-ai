# CommuteBrief: Smart Commute Audio Briefings

[![Build Status](https://img.shields.io/badge/build-passing-brightgreen.svg)](#)
[![Version](https://img.shields.io/badge/version-v1.9.4-blue.svg)](./package.json)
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

The application configures required environment variables in `.env.example`:

```env
# Server Gemini API Key (Required for AI summarization & TTS)
GEMINI_API_KEY=

# Optional Secret Key for Production Auth Tokens
TOKEN_SECRET=
```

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

## 📄 License

This project is licensed under the [License](LICENSE).


