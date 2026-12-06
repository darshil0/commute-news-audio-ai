/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @file server.ts
 * @description CommuteBrief Express server — handles all backend API routes,
 * Gemini AI integration, JWT authentication, cross-device sync, and Vite
 * dev-server middleware.
 *
 * ## API Routes
 * | Method | Path                          | Description                              |
 * |--------|-------------------------------|------------------------------------------|
 * | POST   | `/api/auth/register`          | Create a new user account (bcrypt hash)  |
 * | POST   | `/api/auth/login`             | Authenticate and receive a JWT token     |
 * | POST   | `/api/sync/save`              | Upload full data snapshot (JWT required) |
 * | GET    | `/api/sync/get`               | Download full data snapshot (JWT req.)   |
 * | POST   | `/api/articles/extract`       | SSRF-safe URL fetch + Gemini summarize   |
 * | POST   | `/api/articles/summarize`     | Summarize raw text via Gemini            |
 * | POST   | `/api/articles/search-news`   | Real-time news via Search Grounding      |
 * | POST   | `/api/articles/tts`           | Text-to-Speech via `gemini-3.8-flash-lite-tts` |
 *
 * ## Environment Variables
 * - `GEMINI_API_KEY` *(required)* — Google Gemini API key.
 * - `TOKEN_SECRET`  *(required in production)* — HMAC-SHA256 secret for JWT
 *   signing. Uses an ephemeral cryptographic random secret outside production.
 * - `PORT` *(optional)* — TCP port to listen on. Defaults to `3000`.
 * - `NODE_ENV` — Set to `"production"` to enforce `TOKEN_SECRET` validation.
 *
 * ## Security Controls
 * - Per-IP sliding-window rate limiting on all `/api/articles/*` endpoints.
 * - SSRF protection: DNS-resolved & pinned-IP requests blocking private IP ranges on article URL extraction.
 * - Username allowlist regex: `^[a-z0-9_-]{3,32}$`.
 * - JWT signed with HMAC-SHA256; tokens expire after 7 days.
 */

import express, { NextFunction, Request, Response } from "express";
import path from "path";
import fs from "fs/promises";
import fsSync from "fs";
import http from "http";
import https from "https";
import crypto from "crypto";
import dns from "dns/promises";
import net from "net";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.join(process.cwd(), "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");

/**
 * Validates required environment variables at startup.
 * In production mode, throws a fatal error when `TOKEN_SECRET` is absent.
 * Logs warnings for missing or malformed `GEMINI_API_KEY`.
 * @throws {Error} If `NODE_ENV === "production"` and `TOKEN_SECRET` is unset.
 */
function validateEnvironment() {
  if (process.env.NODE_ENV === "production" && !process.env.TOKEN_SECRET) {
    throw new Error(
      "FATAL: TOKEN_SECRET environment variable must be set in production deployments. Exiting startup.",
    );
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.warn(
      "[Env Warning] GEMINI_API_KEY is not configured. AI features will fail until set.",
    );
  } else if (!apiKey.startsWith("AIza")) {
    console.warn(
      "[Env Warning] GEMINI_API_KEY format looks unexpected (expected prefix 'AIza').",
    );
  }
}

const TOKEN_SECRET =
  process.env.TOKEN_SECRET || crypto.randomBytes(32).toString("hex");

/**
 * Per-IP request timestamp log used by the sliding-window rate limiter.
 * Keyed by `"<path>:<ip>"` to scope limits per endpoint per client.
 */
type RateLimitEntry = { timestamps: number[] };
const rateLimitStore = new Map<string, RateLimitEntry>();

/**
 * Creates an Express middleware that enforces a per-IP sliding-window rate
 * limit scoped to the matched request path.
 *
 * Requests exceeding the limit receive a `429 Too Many Requests` response with
 * a JSON error body. All violations are logged via {@link logStructured}.
 *
 * @param maxRequests - Maximum number of requests allowed in the window.
 * @param windowMs - Window duration in milliseconds.
 * @returns Express middleware function.
 */
function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || "127.0.0.1";
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const windowStart = now - windowMs;

    let entry = rateLimitStore.get(key);
    if (!entry) {
      if (rateLimitStore.size >= 10000) {
        const oldestKey = rateLimitStore.keys().next().value;
        if (oldestKey) rateLimitStore.delete(oldestKey);
      }
      entry = { timestamps: [] };
      rateLimitStore.set(key, entry);
    }

    // Filter out timestamps older than current window
    entry.timestamps = entry.timestamps.filter((ts) => ts > windowStart);

    if (entry.timestamps.length >= maxRequests) {
      logStructured(
        "warn",
        `Rate limit exceeded for IP: ${ip} on ${req.path}`,
        {
          ip,
          endpoint: req.path,
          count: entry.timestamps.length,
        },
      );
      res.status(429).json({
        error: `Too many requests to ${req.path}. Please try again later.`,
      });
      return;
    }

    entry.timestamps.push(now);
    next();
  };
}

const globalRateLimiter = createRateLimiter(60, 60 * 1000); // 60 req/min
const aiRouteRateLimiter = createRateLimiter(15, 60 * 1000); // 15 req/min

// Periodic cleanup of stale rate-limit store entries every 10 minutes
setInterval(
  () => {
    const now = Date.now();
    for (const [key, entry] of rateLimitStore.entries()) {
      entry.timestamps = entry.timestamps.filter((ts) => ts > now - 60000);
      if (entry.timestamps.length === 0) {
        rateLimitStore.delete(key);
      }
    }
  },
  10 * 60 * 1000,
).unref();

function logStructured(
  level: "info" | "warn" | "error",
  message: string,
  metadata?: Record<string, unknown>,
) {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...metadata,
  };
  const jsonStr = JSON.stringify(payload);
  if (level === "error") console.error(jsonStr);
  else if (level === "warn") console.warn(jsonStr);
  else console.log(jsonStr);
}

const USERNAME_REGEX = /^[a-z0-9_-]{3,32}$/;

function isPrivateOrInternalIp(ipOrHost: string): boolean {
  const host = ipOrHost.toLowerCase().trim().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host === "metadata.google.internal" ||
    host === "::" ||
    host === "::1" ||
    host === "0.0.0.0"
  ) {
    return true;
  }

  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (host.startsWith("::ffff:")) {
    const mapped = host.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateOrInternalIp(mapped);
    }
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrInternalIp(ipv4);
      }
    }
    return true;
  }

  // Block IPv6 private/ULA (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
  if (net.isIPv6(host)) {
    const firstHex = host.split(":")[0].padStart(4, "0");
    const firstByte = parseInt(firstHex.slice(0, 2), 16);
    if (firstByte === 0xfc || firstByte === 0xfd) return true; // ULA
    if (firstByte === 0xfe && (parseInt(firstHex[2], 16) & 0xc) === 0x8)
      return true; // fe80::/10 link-local
    if (firstByte === 0xff) return true; // multicast
    if (host === "::" || host === "::1") return true;
    return false;
  }

  const ipMatch = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipMatch) {
    const [, a, b, c, d] = ipMatch.map(Number);
    if (a > 255 || b > 255 || c > 255 || d > 255) return true;
    if (a === 127) return true; // 127.0.0.0/8 (loopback)
    if (a === 10) return true; // 10.0.0.0/8 (private)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (private)
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 (private)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / metadata)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 0) return true; // 0.0.0.0/8
    if (a >= 224) return true; // multicast & reserved
  }
  return false;
}

async function resolveSafePublicIp(
  targetUrl: URL,
): Promise<{ address: string; family: 4 | 6 }> {
  if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
    throw Object.assign(
      new Error("Only http and https protocols are supported."),
      { statusCode: 400 },
    );
  }

  if (isPrivateOrInternalIp(targetUrl.hostname)) {
    throw Object.assign(
      new Error("Access to internal or private addresses is forbidden."),
      { statusCode: 400 },
    );
  }

  const cleanHost = targetUrl.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(cleanHost)) {
    if (isPrivateOrInternalIp(cleanHost)) {
      throw Object.assign(
        new Error("Access to internal or private addresses is forbidden."),
        { statusCode: 400 },
      );
    }
    return { address: cleanHost, family: net.isIPv6(cleanHost) ? 6 : 4 };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(cleanHost, { all: true });
  } catch {
    throw Object.assign(
      new Error("Unable to resolve target hostname safely."),
      { statusCode: 400 },
    );
  }

  if (!records || records.length === 0) {
    throw Object.assign(
      new Error("Unable to resolve target hostname safely."),
      { statusCode: 400 },
    );
  }

  for (const rec of records) {
    if (isPrivateOrInternalIp(rec.address)) {
      throw Object.assign(
        new Error("Access to internal or private addresses is forbidden."),
        { statusCode: 400 },
      );
    }
  }

  const primary = records[0];
  return {
    address: primary.address,
    family: primary.family === 6 ? 6 : 4,
  };
}

function requestWithPinnedIp(
  targetUrl: URL,
  pinned: { address: string; family: 4 | 6 },
): Promise<{ statusCode: number; location?: string; body: string }> {
  return new Promise((resolve, reject) => {
    const client = targetUrl.protocol === "https:" ? https : http;
    const pinnedLookup: http.AgentOptions["lookup"] = (
      _hostname,
      options,
      callback,
    ) => {
      if (options && (options as { all?: boolean }).all) {
        (
          callback as unknown as (
            err: NodeJS.ErrnoException | null,
            addresses: Array<{ address: string; family: number }>,
          ) => void
        )(null, [{ address: pinned.address, family: pinned.family }]);
      } else {
        callback(null, pinned.address, pinned.family);
      }
    };

    const req = client.request(
      targetUrl,
      {
        method: "GET",
        headers: {
          "User-Agent": "Mozilla/5.0",
          Accept: "text/html,application/xhtml+xml",
        },
        lookup: pinnedLookup,
        timeout: 6000,
      },
      (res) => {
        const statusCode = res.statusCode ?? 0;
        const rawLocation = res.headers.location;
        const location = Array.isArray(rawLocation)
          ? rawLocation[0]
          : rawLocation;

        if (statusCode >= 300 && statusCode < 400 && location) {
          res.resume();
          resolve({ statusCode, location, body: "" });
          return;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;
        const maxBytes = 2 * 1024 * 1024; // 2 MB cap

        res.on("data", (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > maxBytes) {
            res.destroy();
            resolve({ statusCode, body: Buffer.concat(chunks).toString("utf-8") });
            return;
          }
          chunks.push(chunk);
        });

        res.on("end", () => {
          resolve({
            statusCode,
            body: Buffer.concat(chunks).toString("utf-8"),
          });
        });

        res.on("error", (err) => reject(err));
      },
    );

    req.on("timeout", () => {
      req.destroy(new Error("Upstream request timed out"));
    });
    req.on("error", (err) => reject(err));
    req.end();
  });
}

async function fetchPublicHtmlSafely(initialUrl: URL): Promise<string> {
  let currentUrl = initialUrl;
  const maxRedirects = 3;

  for (let i = 0; i <= maxRedirects; i++) {
    const pinned = await resolveSafePublicIp(currentUrl);
    const response = await requestWithPinnedIp(currentUrl, pinned);

    if (
      response.statusCode >= 300 &&
      response.statusCode < 400 &&
      response.location
    ) {
      currentUrl = new URL(response.location, currentUrl);
      continue;
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return response.body;
    }
    return "";
  }
  return "";
}

function stripNonContentHtml(rawHtml: string): string {
  return rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
}

type UserRecord = {
  passwordHash: string;
  salt: string;
};

type UsersDb = Record<string, UserRecord>;

type Preferences = {
  summaryLength?: "short" | "medium" | "detailed";
  summaryTone?: "professional" | "engaging" | "concise";
  voiceName?: "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";
  playbackSpeed?: number;
};

type AuthRequest = Request & {
  username?: string;
};

type ApiError = Error & {
  statusCode?: number;
  status?: number;
};

if (!fsSync.existsSync(DATA_DIR)) {
  fsSync.mkdirSync(DATA_DIR, { recursive: true });
}

let aiClient: GoogleGenAI | null = null;
function getAI(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw Object.assign(new Error("GEMINI_API_KEY is not configured."), {
        statusCode: 500,
      });
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return aiClient;
}

let ttsAiClient: GoogleGenAI | null = null;
function getTtsAI(): GoogleGenAI {
  if (!ttsAiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw Object.assign(new Error("GEMINI_API_KEY is not configured."), {
        statusCode: 500,
      });
    }
    ttsAiClient = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return ttsAiClient;
}

async function loadUsers(): Promise<UsersDb> {
  try {
    const raw = await fs.readFile(USERS_FILE, "utf-8");
    return JSON.parse(raw) as UsersDb;
  } catch {
    return {};
  }
}

let usersWriteLock: Promise<void> = Promise.resolve();
async function withUsersLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = usersWriteLock;
  let release!: () => void;
  usersWriteLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

async function saveUsers(users: UsersDb) {
  const tmpFile = `${USERS_FILE}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(users, null, 2), "utf-8");
  await fs.rename(tmpFile, USERS_FILE);
}

function hashPassword(password: string, salt: string): string {
  return crypto
    .pbkdf2Sync(password, salt, 100000, 64, "sha256")
    .toString("hex");
}

function signToken(username: string): string {
  const payload = JSON.stringify({ username, ts: Date.now() });
  const body = Buffer.from(payload).toString("base64url");
  const sig = crypto
    .createHmac("sha256", TOKEN_SECRET)
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

function verifyToken(token: string): string | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = crypto
    .createHmac("sha256", TOKEN_SECRET)
    .update(body)
    .digest("base64url");

  const sigBuffer = Buffer.from(sig);
  const expectedBuffer = Buffer.from(expected);

  // Timing safe equal throws an error if buffers have different lengths.
  // Compare lengths first to prevent crashes.
  if (sigBuffer.length !== expectedBuffer.length) return null;
  if (!crypto.timingSafeEqual(sigBuffer, expectedBuffer)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf-8"),
    ) as { username?: string; ts?: number };
    if (!payload.username) return null;
    if (payload.ts && Date.now() - payload.ts > 7 * 24 * 60 * 60 * 1000) {
      return null; // Token expired after 7 days
    }
    return payload.username;
  } catch {
    return null;
  }
}

function cleanAndParseJson<T>(rawText: string, fallback: T): T {
  if (!rawText || !rawText.trim()) return fallback;
  let cleaned = rawText.trim();

  // Strip markdown code fences if present (e.g. ```json ... ```)
  if (cleaned.startsWith("```")) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Attempt extracting json block using regex
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]) as T;
      } catch {
        // ignore
      }
    }
    return fallback;
  }
}

function toError(err: unknown, fallback: string): ApiError {
  if (err instanceof Error) return err as ApiError;
  return Object.assign(new Error(fallback), { statusCode: 500 });
}

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function authenticateToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    res.status(401).json({ error: "No token provided." });
    return;
  }

  const username = verifyToken(token);
  if (!username) {
    res.status(403).json({ error: "Invalid session token." });
    return;
  }

  req.username = username;
  next();
}

function verifyPasswordHash(
  password: string,
  salt: string,
  storedHex: string,
): boolean {
  const derived = crypto.pbkdf2Sync(password, salt, 100000, 64, "sha256");
  const stored = Buffer.from(storedHex, "hex");
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isValidTombstoneArray(arr: unknown): boolean {
  if (arr === undefined) return true;
  if (!Array.isArray(arr) || arr.length > 500) return false;
  return arr.every(
    (item) =>
      isPlainObject(item) &&
      typeof item.id === "string" &&
      typeof item.deletedAt === "string",
  );
}

function isValidSyncPayload(body: unknown): body is Record<string, unknown> {
  if (!isPlainObject(body)) return false;
  if (!Array.isArray(body.articles) || body.articles.length > 2000) return false;
  if (!Array.isArray(body.playlists) || body.playlists.length > 500)
    return false;
  if (!Array.isArray(body.progress) || body.progress.length > 2000) return false;
  if (!Array.isArray(body.queue) || body.queue.length > 2000) return false;
  if (!isPlainObject(body.preferences)) return false;

  const validArticles = body.articles.every(
    (art) =>
      isPlainObject(art) &&
      typeof art.id === "string" &&
      typeof art.title === "string" &&
      typeof art.summary === "string" &&
      typeof art.isSaved === "boolean" &&
      typeof art.isDownloaded === "boolean" &&
      typeof art.createdAt === "string",
  );
  if (!validArticles) return false;

  const validPlaylists = body.playlists.every(
    (pl) =>
      isPlainObject(pl) &&
      typeof pl.id === "string" &&
      typeof pl.name === "string" &&
      Array.isArray(pl.articleIds) &&
      pl.articleIds.every((id) => typeof id === "string"),
  );
  if (!validPlaylists) return false;

  const validProgress = body.progress.every(
    (prog) =>
      isPlainObject(prog) &&
      typeof prog.articleId === "string" &&
      typeof prog.position === "number" &&
      Number.isFinite(prog.position) &&
      typeof prog.duration === "number" &&
      Number.isFinite(prog.duration) &&
      typeof prog.completed === "boolean" &&
      typeof prog.lastPlayed === "string",
  );
  if (!validProgress) return false;

  if (!body.queue.every((id) => typeof id === "string")) return false;

  const prefs = body.preferences;
  if (
    typeof prefs.summaryLength !== "string" ||
    typeof prefs.summaryTone !== "string" ||
    typeof prefs.voiceName !== "string" ||
    typeof prefs.theme !== "string" ||
    typeof prefs.playbackSpeed !== "number" ||
    !Number.isFinite(prefs.playbackSpeed)
  ) {
    return false;
  }

  if (
    !isValidTombstoneArray(body.deletedArticles) ||
    !isValidTombstoneArray(body.deletedPlaylists)
  ) {
    return false;
  }

  return true;
}

const userSyncLocks = new Map<string, Promise<void>>();
async function withUserSyncLock<T>(
  username: string,
  fn: () => Promise<T>,
): Promise<T> {
  const previous = userSyncLocks.get(username) ?? Promise.resolve();
  let release!: () => void;
  const nextLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  userSyncLocks.set(username, nextLock);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (userSyncLocks.get(username) === nextLock) {
      userSyncLocks.delete(username);
    }
  }
}

function resolveUserSyncPath(username: string): string | null {
  if (!USERNAME_REGEX.test(username)) return null;
  const baseDir = path.resolve(DATA_DIR);
  const resolved = path.resolve(baseDir, `sync_${username}.json`);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

export async function createApp() {
  validateEnvironment();

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "10mb" }));
  app.use("/api", globalRateLimiter);

  app.post(
    "/api/auth/register",
    asyncHandler(async (req, res) => {
      const { username, password } = req.body as {
        username?: unknown;
        password?: unknown;
      };

      if (typeof username !== "string" || typeof password !== "string") {
        res.status(400).json({ error: "Username and password are required." });
        return;
      }

      const uClean = username.trim().toLowerCase();
      if (
        !USERNAME_REGEX.test(uClean) ||
        password.length < 8 ||
        password.length > 256
      ) {
        res.status(400).json({
          error:
            "Username must be 3-32 alphanumeric characters, underscores, or hyphens; password 8-256 chars.",
        });
        return;
      }

      const registered = await withUsersLock(async () => {
        const users = await loadUsers();
        if (users[uClean]) {
          return false;
        }
        const salt = crypto.randomBytes(16).toString("hex");
        users[uClean] = { passwordHash: hashPassword(password, salt), salt };
        await saveUsers(users);
        return true;
      });

      if (!registered) {
        res.status(409).json({ error: "Username is already registered." });
        return;
      }

      logStructured("info", `User registered successfully: ${uClean}`, {
        username: uClean,
      });
      res.json({ username: uClean, token: signToken(uClean) });
    }),
  );

  app.post(
    "/api/auth/login",
    asyncHandler(async (req, res) => {
      const { username, password } = req.body as {
        username?: unknown;
        password?: unknown;
      };

      if (
        typeof username !== "string" ||
        typeof password !== "string" ||
        password.length > 256
      ) {
        res.status(400).json({ error: "Username and password are required." });
        return;
      }

      const uClean = username.trim().toLowerCase();
      const users = await loadUsers();
      const user = users[uClean];

      if (!user || !verifyPasswordHash(password, user.salt, user.passwordHash)) {
        logStructured(
          "warn",
          `Login failed for user '${uClean}': invalid credentials`,
          {
            username: uClean,
            ip: req.ip || req.socket.remoteAddress,
          },
        );
        res.status(401).json({ error: "Invalid username or password." });
        return;
      }

      logStructured("info", `User logged in successfully: ${uClean}`, {
        username: uClean,
      });
      res.json({ username: uClean, token: signToken(uClean) });
    }),
  );

  app.post(
    "/api/sync/save",
    authenticateToken,
    asyncHandler(async (req: AuthRequest, res) => {
      if (!req.username) {
        res.status(400).json({ error: "Invalid username format." });
        return;
      }
      const syncFile = resolveUserSyncPath(req.username);
      if (!syncFile) {
        res.status(403).json({ error: "Forbidden file path access." });
        return;
      }

      if (!isValidSyncPayload(req.body)) {
        res.status(400).json({ error: "Invalid sync payload format." });
        return;
      }

      const username = req.username;
      const tmpFile = `${syncFile}.${crypto.randomBytes(6).toString("hex")}.tmp`;
      await withUserSyncLock(username, async () => {
        await fs.writeFile(
          tmpFile,
          JSON.stringify(req.body, null, 2),
          "utf-8",
        );
        await fs.rename(tmpFile, syncFile);
      });
      res.json({ success: true, timestamp: Date.now() });
    }),
  );

  app.get(
    "/api/sync/get",
    authenticateToken,
    asyncHandler(async (req: AuthRequest, res) => {
      if (!req.username) {
        res.status(400).json({ error: "Invalid username format." });
        return;
      }
      const syncFile = resolveUserSyncPath(req.username);
      if (!syncFile) {
        res.status(403).json({ error: "Forbidden file path access." });
        return;
      }

      try {
        const data = JSON.parse(await fs.readFile(syncFile, "utf-8"));
        res.json(data);
      } catch {
        res.json({ empty: true });
      }
    }),
  );

  app.post(
    "/api/articles/extract",
    aiRouteRateLimiter,
    asyncHandler(async (req, res) => {
      const { url, preferences } = req.body as {
        url?: unknown;
        preferences?: Preferences;
      };

      if (typeof url !== "string" || !url.trim()) {
        res.status(400).json({ error: "Valid article URL is required." });
        return;
      }

      if (url.length > 2000) {
        res
          .status(400)
          .json({ error: "URL exceeds maximum length of 2000 characters." });
        return;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(url.trim());
      } catch {
        res.status(400).json({ error: "Invalid URL format." });
        return;
      }

      await resolveSafePublicIp(parsedUrl);

      let html = "";
      try {
        html = stripNonContentHtml(await fetchPublicHtmlSafely(parsedUrl));
      } catch (err) {
        if ((err as ApiError).statusCode === 400) throw err;
        html = "";
      }

      const lengthText =
        preferences?.summaryLength === "detailed"
          ? "detailed, structured summary (around 300-400 words) with multiple bullet points"
          : preferences?.summaryLength === "short"
            ? "very concise summary (around 100 words)"
            : "standard executive summary (around 200 words)";

      const toneText =
        preferences?.summaryTone === "professional"
          ? "formal, objective, professional corporate newsletter"
          : preferences?.summaryTone === "engaging"
            ? "engaging, storytelling podcast style, using conversational speech patterns"
            : "straight-to-the-point, highly concise facts-only";

      const prompt = html
        ? `Extract the main article title, author, and body from this HTML, then summarize it in a ${lengthText} and ${toneText} style. Only extract factual content from the provided source HTML; do not invent or hallucinate unverified details.

Return strict JSON:
{"title":"...","author":"...","summary":"..."}

HTML:
${html.slice(0, 50000)}`
        : `Extract and summarize the article at ${parsedUrl.href} in a ${lengthText} and ${toneText} style. Only extract factual content from the source article; do not invent or hallucinate unverified details.

Return strict JSON:
{"title":"...","author":"...","summary":"..."}`;

      const ai = getAI();
      const result = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          ...(html
            ? {
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    author: { type: Type.STRING },
                    summary: { type: Type.STRING },
                  },
                },
              }
            : { tools: [{ googleSearch: {} }] }),
        },
      });

      const text = result.text?.trim() ?? "{}";
      const parsed = cleanAndParseJson<{
        title?: string;
        author?: string;
        summary?: string;
      }>(text, {
        title: "Extracted Article",
        summary: "Could not generate summary for this article.",
      });
      res.json({
        title: parsed.title || "Extracted Article",
        author: parsed.author || undefined,
        summary: parsed.summary || "Summary unavailable.",
      });
    }),
  );

  app.post(
    "/api/articles/summarize",
    aiRouteRateLimiter,
    asyncHandler(async (req, res) => {
      const { text, title, preferences } = req.body as {
        text?: unknown;
        title?: unknown;
        preferences?: Preferences;
      };

      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Article text is required." });
        return;
      }

      if (text.length > 50000) {
        res.status(413).json({
          error: `Article text exceeds maximum length of 50000 characters. Received ${text.length} characters.`,
        });
        return;
      }

      const safeTitle =
        typeof title === "string" && title.trim() ? title.trim() : "Untitled";
      const lengthText =
        preferences?.summaryLength === "detailed"
          ? "detailed, structured summary (around 300-400 words) with multiple bullet points"
          : preferences?.summaryLength === "short"
            ? "very concise summary (around 100 words)"
            : "standard executive summary (around 200 words)";

      const toneText =
        preferences?.summaryTone === "professional"
          ? "formal, objective, professional corporate newsletter"
          : preferences?.summaryTone === "engaging"
            ? "engaging, storytelling podcast style, using conversational speech patterns"
            : "straight-to-the-point, highly concise facts-only";

      const prompt = `You are a professional audio script editor. Summarize the provided article text into a natural TTS-friendly audio briefing.

Article Title: ${safeTitle}

Requirements:
- Generate a ${lengthText}.
- Use a ${toneText} tone.
- Do not include markdown, HTML, or stage directions.

Return strict JSON object with fields "title" and "summary".

Article Content:
${text}`;

      const ai = getAI();
      const result = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
            },
          },
        },
      });

      const parsed = cleanAndParseJson<{ title?: string; summary?: string }>(
        result.text?.trim() ?? "{}",
        {
          title: safeTitle,
          summary: text.slice(0, 300) + "...",
        },
      );
      res.json({
        title: parsed.title || safeTitle,
        summary: parsed.summary || text.slice(0, 300),
      });
    }),
  );

  app.post(
    "/api/articles/search-news",
    aiRouteRateLimiter,
    asyncHandler(async (req, res) => {
      const { query, preferences } = req.body as {
        query?: unknown;
        preferences?: Preferences;
      };

      if (typeof query !== "string" || !query.trim()) {
        res.status(400).json({ error: "Search query is required." });
        return;
      }

      if (query.trim().length > 200) {
        res.status(400).json({
          error: "Search query exceeds maximum length of 200 characters.",
        });
        return;
      }

      const safeQuery = query.trim();
      const lengthText =
        preferences?.summaryLength === "detailed"
          ? "detailed, structured summary (around 300-400 words) with key takeaways"
          : preferences?.summaryLength === "short"
            ? "very concise brief (around 100 words)"
            : "standard executive brief (around 200 words)";

      const toneText =
        preferences?.summaryTone === "professional"
          ? "formal, objective, professional corporate news brief"
          : preferences?.summaryTone === "engaging"
            ? "engaging, storytelling podcast style, using conversational speech patterns"
            : "straight-to-the-point, highly concise facts-only";

      const prompt = `Search for the latest real-time news, updates, and developments regarding "${safeQuery}".
Summarize the most recent and relevant information into an audio-first commute news briefing.

Requirements:
- ${lengthText}.
- ${toneText} tone.
- Rely on fresh live search results.
- Do not include markdown code block formatting or stage directions in the summary text.

Return strict JSON:
{"title":"Headline describing the news summary","category":"Topic Category","summary":"Clear narrative text ready for audio narration"}`;

      const ai = getAI();
      const result = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          tools: [{ googleSearch: {} }],
        },
      });

      const text = result.text?.trim() ?? "{}";
      const parsed = cleanAndParseJson<{
        title?: string;
        category?: string;
        summary?: string;
      }>(text, {
        title: `Latest News: ${safeQuery}`,
        category: "Search Grounding",
        summary: "Summary generated from live search.",
      });

      type GroundingChunk = { web?: { uri?: string; title?: string } };
      const groundingChunks = (result.candidates?.[0]?.groundingMetadata
        ?.groundingChunks || []) as GroundingChunk[];
      const sources: Array<{ title: string; url: string }> = [];
      for (const chunk of groundingChunks) {
        if (chunk?.web?.uri) {
          sources.push({
            title: chunk.web.title || chunk.web.uri,
            url: chunk.web.uri,
          });
        }
      }

      res.json({
        title: parsed.title || `Latest News: ${safeQuery}`,
        category: parsed.category || "Search Grounding",
        summary: parsed.summary || "Summary generated from live web search.",
        sources,
      });
    }),
  );

  app.post(
    "/api/articles/tts",
    aiRouteRateLimiter,
    asyncHandler(async (req, res) => {
      const { text, voiceName, speed } = req.body as {
        text?: unknown;
        voiceName?: unknown;
        speed?: unknown;
      };

      if (typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Text is required for TTS." });
        return;
      }

      const trimmedText = text.trim();
      if (trimmedText.length < 2) {
        res
          .status(400)
          .json({ error: "Text must be at least 2 characters long." });
        return;
      }

      if (trimmedText.length > 10000) {
        res.status(413).json({
          error: "TTS text exceeds maximum length of 10000 characters.",
        });
        return;
      }

      if (/<[^>]+>/.test(trimmedText)) {
        logStructured(
          "warn",
          "TTS text contains HTML/SSML tags; tags will be spoken verbatim or stripped",
          {
            sample: trimmedText.slice(0, 50),
          },
        );
      }

      const validVoices = [
        "Kore",
        "Puck",
        "Charon",
        "Fenrir",
        "Zephyr",
      ] as const;
      type VoiceName = (typeof validVoices)[number];
      const voice: VoiceName = validVoices.includes(voiceName as VoiceName)
        ? (voiceName as VoiceName)
        : "Kore";

      const numericSpeed =
        typeof speed === "number" && Number.isFinite(speed) ? speed : 1;

      const ttsAi = getTtsAI();
      const result = await ttsAi.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [{ role: "user", parts: [{ text: trimmedText }] }],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voice },
            },
          },
        },
      });

      type PartWithInlineData = {
        inlineData?: { data?: string; mimeType?: string };
      };
      const parts = (result.candidates?.[0]?.content?.parts ||
        []) as PartWithInlineData[];
      const audioPart = parts.find((part) => part.inlineData?.data)?.inlineData;
      const audioData = audioPart?.data;
      const mimeType = audioPart?.mimeType || "audio/wav";

      if (!audioData) {
        res
          .status(500)
          .json({ error: "TTS model did not return any audio data." });
        return;
      }

      res.json({ audioBase64: audioData, mimeType, speed: numericSpeed });
    }),
  );

  app.use("/api/*", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  if (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (process.env.NODE_ENV === "production") {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.use((err: ApiError, req: Request, res: Response, _next: NextFunction) => {
    const rawStatus = err.statusCode ?? err.status;
    const status =
      rawStatus &&
      Number.isInteger(rawStatus) &&
      rawStatus >= 400 &&
      rawStatus < 600
        ? rawStatus
        : 500;
    const isOperational = status < 500;

    logStructured(
      status >= 500 ? "error" : "warn",
      err.message || "Request handling error",
      {
        path: req.path,
        method: req.method,
        status,
        stack: status >= 500 ? err.stack : undefined,
      },
    );

    res.status(status).json({
      error:
        isOperational || err.message?.startsWith("GEMINI_API_KEY")
          ? err.message
          : "An internal server error occurred.",
    });
  });

  return app;
}

async function startServer() {
  const app = await createApp();
  app.listen(PORT, "0.0.0.0", () => {
    logStructured("info", `CommuteNews Server running on port ${PORT}`, {
      port: PORT,
    });
  });
}

if (process.env.NODE_ENV !== "test") {
  startServer().catch((err) => {
    console.error(
      "Failed to start server:",
      toError(err, "Failed to start server"),
    );
    process.exit(1);
  });
}
