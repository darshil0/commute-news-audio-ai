/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @file src/lib/api.ts
 * @description REST client for all CommuteBrief Express server endpoints.
 *
 * All public methods are `static` on {@link ApiService} and communicate with
 * the Express server via the Fetch API. Network connectivity is pre-checked
 * with {@link isLikelyOnline} before any request is dispatched.
 *
 * Server base URLs (same origin, relative paths):
 * - Health:   `/healthz`
 * - Auth:     `/api/auth/register`, `/api/auth/login`, `/api/auth/change-password`,
 *             `/api/auth/logout-all`, `/api/auth/account`
 * - Sync:     `/api/sync/save`, `/api/sync/get`
 * - Articles: `/api/articles/extract`, `/api/articles/summarize`,
 *             `/api/articles/search-news`, `/api/articles/tts`
 */

import { UserPreferences, SyncData } from "../types";

// ---------------------------------------------------------------------------
// Internal response shapes
// ---------------------------------------------------------------------------

/** Shape of a successful authentication response from `/api/auth/*`. */
interface AuthResponse {
  username: string;
  token: string;
}

/** Shape of a successful password-change response from `/api/auth/change-password`. */
interface ChangePasswordResponse {
  success: boolean;
  username: string;
  token: string;
}

/** Shape of a successful summarization response from `/api/articles/*`. */
interface SummarizeResponse {
  title: string;
  author?: string;
  summary: string;
  source?: "fetched" | "grounded";
  sources?: GroundedSource[];
}

/** A single grounded web source citation returned with search results. */
export interface GroundedSource {
  /** Page title of the cited source. */
  title: string;
  /** Canonical URL of the cited source. */
  url: string;
}

/**
 * Shape of the response from `POST /api/articles/search-news`.
 * Produced by Gemini Search Grounding.
 */
export interface SearchNewsResponse {
  /** AI-generated headline for the search result. */
  title: string;
  /** Inferred content category (e.g. "Technology", "Finance"). */
  category: string;
  /** AI-generated summary of grounded search results. */
  summary: string;
  /** Array of live web source citations used in grounding. */
  sources: GroundedSource[];
}

/** Shape of the response from `POST /api/articles/tts`. */
interface TTSResponse {
  /** Base-64 encoded audio data. */
  audioBase64: string;
  mimeType?: string;
}

const SAFE_AUDIO_MIME_REGEX = /^audio\/[a-z0-9.+-]+$/i;

export function buildAudioDataUrl(
  base64: string,
  explicitMimeType?: string,
): string {
  const cleanedMime = explicitMimeType?.trim();
  if (cleanedMime && SAFE_AUDIO_MIME_REGEX.test(cleanedMime)) {
    return `data:${cleanedMime};base64,${base64}`;
  }
  if (base64.startsWith("UklG")) {
    return `data:audio/wav;base64,${base64}`;
  }
  if (base64.startsWith("SUQz") || base64.startsWith("//u")) {
    return `data:audio/mpeg;base64,${base64}`;
  }
  return `data:audio/wav;base64,${base64}`;
}

/** Error body shape returned by Express endpoints on failure. */
interface ApiErrorBody {
  error?: string;
  message?: string;
  code?: string;
  serverRev?: number;
  snapshot?: SyncData | null;
}

/** Response shape from `POST /api/sync/save`. */
export interface SyncSaveResponse {
  rev: number;
  updatedAt: string;
}

/** Result union from `GET /api/sync/get` distinguishing empty, auth failure, and server/network unavailability. */
export type SyncGetResult =
  | { status: "ok"; rev: number; updatedAt: string; data: SyncData }
  | { status: "empty"; rev: 0 }
  | { status: "unauthorized" }
  | { status: "unavailable" };

/** Typed HTTP error returned when a server endpoint responds with non-2xx. */
export class ApiHttpError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfter?: number;
  readonly body?: ApiErrorBody;

  constructor(
    message: string,
    status: number,
    code?: string,
    retryAfter?: number,
    body?: ApiErrorBody,
  ) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.body = body;
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Reads a JSON body from a {@link Response}, throwing if the content-type is
 * not `application/json`.
 * @template T - Expected shape of the parsed JSON body.
 */
async function readJson<T>(res: Response): Promise<T> {
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error(
      `Expected JSON response, received ${contentType || "unknown content type"}.`,
    );
  }
  return (await res.json()) as T;
}

/**
 * Reads a JSON body from a {@link Response} only when the content-type is
 * `application/json`. Returns `null` for all other content types.
 * @template T - Expected shape of the parsed JSON body.
 */
async function readMaybeJson<T>(res: Response): Promise<T | null> {
  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) return null;
  return (await res.json()) as T;
}

/**
 * Extracts structured error details from a non-OK {@link Response},
 * falling back to `fallback` when the body cannot be parsed.
 */
async function readErrorDetails(
  res: Response,
  fallback: string,
): Promise<{
  message: string;
  code?: string;
  retryAfter?: number;
  body?: ApiErrorBody;
}> {
  const data = await readMaybeJson<ApiErrorBody>(res);
  const rawRetryAfter = res.headers.get("retry-after");
  const parsedRetry = rawRetryAfter ? Number.parseInt(rawRetryAfter, 10) : NaN;
  return {
    message: data?.error || data?.message || fallback,
    code: typeof data?.code === "string" ? data.code : undefined,
    retryAfter: Number.isFinite(parsedRetry) ? parsedRetry : undefined,
    body: data ?? undefined,
  };
}

/**
 * Sends a `fetch` request and returns the parsed JSON body.
 * Throws an {@link ApiHttpError} on non-2xx status or {@link Error} on network failure.
 */
async function requestJson<T>(
  input: RequestInfo | URL,
  init: RequestInit,
  fallbackError: string,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch {
    throw new Error(
      "Network error. Please check your connection and try again.",
    );
  }

  if (!res.ok) {
    const details = await readErrorDetails(res, fallbackError);
    throw new ApiHttpError(
      details.message,
      res.status,
      details.code,
      details.retryAfter,
      details.body,
    );
  }

  return readJson<T>(res);
}

function buildHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

/**
 * Returns `true` when the browser reports that it is online.
 * Falls back to `true` in non-browser environments (SSR / test).
 */
function isLikelyOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine;
}

// ---------------------------------------------------------------------------
// Public API service
// ---------------------------------------------------------------------------

/**
 * Static service class for all CommuteBrief server API calls.
 *
 * All methods check connectivity with {@link isLikelyOnline} before
 * dispatching requests to avoid noisy network errors when offline.
 */
export class ApiService {
  /**
   * Registers a new account on `POST /api/auth/register`.
   * @param username - Lowercase username (regex `^[a-z0-9_-]{3,32}$`).
   * @param password - Plaintext password (hashed server-side with PBKDF2-SHA256).
   * @returns HMAC-SHA256 v1 session token and confirmed username on success.
   * @throws {ApiHttpError} If the username is taken or validation fails.
   */
  static async register(
    username: string,
    password: string,
  ): Promise<AuthResponse> {
    return requestJson<AuthResponse>(
      "/api/auth/register",
      {
        method: "POST",
        headers: buildHeaders(),
        body: JSON.stringify({ username, password }),
      },
      "Registration failed",
    );
  }

  /**
   * Authenticates an existing account on `POST /api/auth/login`.
   * @param username - Account username.
   * @param password - Account password.
   * @returns HMAC-SHA256 v1 session token and confirmed username on success.
   * @throws {ApiHttpError} If credentials are invalid.
   */
  static async login(
    username: string,
    password: string,
  ): Promise<AuthResponse> {
    return requestJson<AuthResponse>(
      "/api/auth/login",
      {
        method: "POST",
        headers: buildHeaders(),
        body: JSON.stringify({ username, password }),
      },
      "Authentication failed",
    );
  }

  /**
   * Rotates password and revokes previous session tokens via `POST /api/auth/change-password`.
   */
  static async changePassword(
    token: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<ChangePasswordResponse> {
    return requestJson<ChangePasswordResponse>(
      "/api/auth/change-password",
      {
        method: "POST",
        headers: buildHeaders(token),
        body: JSON.stringify({ currentPassword, newPassword }),
      },
      "Password change failed",
    );
  }

  /**
   * Revokes all active session tokens for the authenticated user via `POST /api/auth/logout-all`.
   */
  static async logoutAll(token: string): Promise<void> {
    await requestJson<{ success: boolean }>(
      "/api/auth/logout-all",
      {
        method: "POST",
        headers: buildHeaders(token),
        body: JSON.stringify({}),
      },
      "Failed to revoke sessions",
    );
  }

  /**
   * Permanently deletes the authenticated user account and server sync snapshot.
   */
  static async deleteAccount(token: string, password: string): Promise<void> {
    await requestJson<{ success: boolean }>(
      "/api/auth/account",
      {
        method: "DELETE",
        headers: buildHeaders(token),
        body: JSON.stringify({ password }),
      },
      "Account deletion failed",
    );
  }

  /**
   * Uploads a full data snapshot to `POST /api/sync/save` with optimistic locking (`baseRev`).
   */
  static async backupData(
    token: string,
    baseRev: number,
    data: SyncData,
  ): Promise<SyncSaveResponse> {
    if (!isLikelyOnline()) {
      throw new Error(
        "Offline: Sync is queued and will execute when reconnected.",
      );
    }

    return requestJson<SyncSaveResponse>(
      "/api/sync/save",
      {
        method: "POST",
        headers: buildHeaders(token),
        body: JSON.stringify({ baseRev, data }),
      },
      "Backup sync failed",
    );
  }

  /**
   * Downloads the latest data snapshot envelope from `GET /api/sync/get`.
   * Explicitly distinguishes `"empty"`, `"unauthorized"`, and `"unavailable"`
   * so callers never overwrite server state when a read fails.
   */
  static async getBackupData(token: string): Promise<SyncGetResult> {
    if (!isLikelyOnline()) {
      return { status: "unavailable" };
    }

    let res: Response;
    try {
      res = await fetch("/api/sync/get", {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      return { status: "unavailable" };
    }

    if (res.status === 401 || res.status === 403) {
      return { status: "unauthorized" };
    }

    if (!res.ok) {
      return { status: "unavailable" };
    }

    const rawBody = await readMaybeJson<unknown>(res);
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return { status: "unavailable" };
    }

    if (
      "empty" in rawBody &&
      Boolean((rawBody as { empty?: unknown }).empty)
    ) {
      return { status: "empty", rev: 0 };
    }

    const envelope = rawBody as {
      rev?: unknown;
      updatedAt?: unknown;
      data?: unknown;
    };
    const rawSync =
      envelope.data && typeof envelope.data === "object"
        ? (envelope.data as Partial<SyncData>)
        : (rawBody as Partial<SyncData>);

    const rev =
      typeof envelope.rev === "number" && Number.isInteger(envelope.rev)
        ? envelope.rev
        : 1;
    const updatedAt =
      typeof envelope.updatedAt === "string" ? envelope.updatedAt : "";

    if (
      !Array.isArray(rawSync.articles) ||
      !Array.isArray(rawSync.playlists) ||
      !rawSync.preferences ||
      typeof rawSync.preferences !== "object"
    ) {
      return { status: "unavailable" };
    }

    return {
      status: "ok",
      rev,
      updatedAt,
      data: {
        articles: rawSync.articles,
        playlists: rawSync.playlists,
        progress: Array.isArray(rawSync.progress) ? rawSync.progress : [],
        preferences: rawSync.preferences,
        queue: Array.isArray(rawSync.queue) ? rawSync.queue : [],
        deletedArticles: Array.isArray(rawSync.deletedArticles)
          ? rawSync.deletedArticles
          : undefined,
        deletedPlaylists: Array.isArray(rawSync.deletedPlaylists)
          ? rawSync.deletedPlaylists
          : undefined,
      },
    };
  }

  /**
   * Fetches, extracts, and summarizes a web article via
   * `POST /api/articles/extract`.
   */
  static async extractUrl(
    url: string,
    preferences: UserPreferences,
    token?: string,
    allowGrounded = false,
  ): Promise<SummarizeResponse> {
    if (!isLikelyOnline()) {
      throw new Error(
        "Internet connection required to import and summarize URLs.",
      );
    }

    return requestJson<SummarizeResponse>(
      "/api/articles/extract",
      {
        method: "POST",
        headers: buildHeaders(token),
        body: JSON.stringify({ url, preferences, allowGrounded }),
      },
      "Failed to extract and process the website URL.",
    );
  }

  /**
   * Summarizes user-provided raw text via `POST /api/articles/summarize`.
   */
  static async summarizeText(
    text: string,
    title: string,
    preferences: UserPreferences,
    token?: string,
  ): Promise<SummarizeResponse> {
    if (!isLikelyOnline()) {
      throw new Error("Internet connection required to generate summaries.");
    }

    return requestJson<SummarizeResponse>(
      "/api/articles/summarize",
      {
        method: "POST",
        headers: buildHeaders(token),
        body: JSON.stringify({ text, title, preferences }),
      },
      "Summarization failed.",
    );
  }

  /**
   * Searches real-time news using Gemini Search Grounding via
   * `POST /api/articles/search-news`.
   */
  static async searchNews(
    query: string,
    preferences: UserPreferences,
    token?: string,
  ): Promise<SearchNewsResponse> {
    if (!isLikelyOnline()) {
      throw new Error("Internet connection required to search real-time news.");
    }

    return requestJson<SearchNewsResponse>(
      "/api/articles/search-news",
      {
        method: "POST",
        headers: buildHeaders(token),
        body: JSON.stringify({ query, preferences }),
      },
      "Search grounding failed.",
    );
  }

  /**
   * Generates TTS audio via `POST /api/articles/tts`.
   */
  static async generateTTS(
    text: string,
    voiceName: string,
    speed: number,
    token?: string,
  ): Promise<{ audioBase64: string; mimeType: string }> {
    if (!isLikelyOnline()) {
      throw new Error(
        "Internet connection required to generate audio voiceover.",
      );
    }

    const data = await requestJson<TTSResponse>(
      "/api/articles/tts",
      {
        method: "POST",
        headers: buildHeaders(token),
        body: JSON.stringify({ text, voiceName, speed }),
      },
      "TTS voice synthesis failed.",
    );

    return {
      audioBase64: data.audioBase64,
      mimeType: data.mimeType || "audio/wav",
    };
  }
}
