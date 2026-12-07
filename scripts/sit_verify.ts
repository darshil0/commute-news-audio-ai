/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { AddressInfo } from "node:net";

import { ThinkingLevel } from "@google/genai";
import { searchAndFilterArticles, scoreArticle, tokenize } from "../src/utils/search";
import { buildAudioDataUrl } from "../src/lib/api";
import {
  getNextTabKey,
  resolveShortcutAction,
} from "../src/hooks/useKeyboardShortcuts";
import { Article } from "../src/types";
import {
  createApp,
  pruneSyncTombstones,
  sanitizeThinkingLevelForModel,
  type StorageBackend,
} from "../server";

async function runUnitTests() {
  // 1. Search utility tests
  assert.deepEqual(tokenize(null), []);
  assert.deepEqual(tokenize(undefined), []);
  assert.deepEqual(tokenize("Café & Solar-Transit"), ["cafe", "&", "solar", "transit"]);

  const articles: Article[] = [
    {
      id: "a1",
      title: "Solar Microgrids in Transit",
      author: "Marcus Lin",
      summary: "Cities adopt solar transit.",
      category: "Science",
      tags: ["Solar", "Transit"],
      voiceName: "Zephyr",
      isDownloaded: true,
      isSaved: false,
      createdAt: "2026-01-02T00:00:00.000Z",
      playCount: 1,
    },
    {
      id: "a2",
      title: "AI Briefings on Trains",
      author: "Elena Vance",
      summary: "Commuters enjoy personalized audio briefs.",
      category: "Technology",
      tags: ["AI", "Audio"],
      voiceName: "Kore",
      isDownloaded: false,
      isSaved: true,
      createdAt: "2026-01-03T00:00:00.000Z",
      playCount: 2,
    },
  ];

  assert.equal(scoreArticle(null, ["solar"]), 0);
  assert.ok(scoreArticle(articles[0], ["solar", "transit"]) > 15);
  assert.equal(searchAndFilterArticles(null, "", "All").length, 0);
  assert.deepEqual(
    searchAndFilterArticles(articles, "", "Saved").map((a) => a.id),
    ["a2"],
  );
  assert.deepEqual(
    searchAndFilterArticles(articles, "downloaded", "All").map((a) => a.id),
    ["a1"],
  );
  assert.deepEqual(
    searchAndFilterArticles(articles, "solar", "All").map((a) => a.id),
    ["a1"],
  );

  // 2. Audio Data URL sniffing tests
  assert.equal(
    buildAudioDataUrl("UklGRg=="),
    "data:audio/wav;base64,UklGRg==",
  );
  assert.equal(
    buildAudioDataUrl("SUQzBAAAAA=="),
    "data:audio/mpeg;base64,SUQzBAAAAA==",
  );
  assert.equal(
    buildAudioDataUrl("AAAA", "audio/ogg"),
    "data:audio/ogg;base64,AAAA",
  );
  assert.equal(
    buildAudioDataUrl("AAAA", "audio/webm"),
    "data:audio/webm;base64,AAAA",
  );
  assert.equal(
    buildAudioDataUrl("AAAA", "text/html"),
    "data:audio/wav;base64,AAAA",
  );

  // 3. Global keyboard shortcut resolver & tab navigation tests
  const tabs = ["home", "intake", "playlists", "queue", "profile"] as const;
  assert.equal(getNextTabKey(tabs, "home", 1), "intake");
  assert.equal(getNextTabKey(tabs, "profile", 1), "home");
  assert.equal(getNextTabKey(tabs, "home", -1), "profile");
  assert.equal(getNextTabKey(tabs, "queue", -1), "playlists");

  const baseEvent = {
    isEditableTarget: false,
    isInteractiveSpaceTarget: false,
    activeDialog: "none" as const,
  };

  assert.equal(
    resolveShortcutAction({ ...baseEvent, key: " ", code: "Space" }),
    "toggle_play_pause",
  );
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: " ",
      code: "Space",
      isInteractiveSpaceTarget: true,
    }),
    null,
  );
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: " ",
      code: "Space",
      isEditableTarget: true,
    }),
    null,
  );
  assert.equal(
    resolveShortcutAction({ ...baseEvent, key: " ", code: "Space", repeat: true }),
    null,
  );
  assert.equal(
    resolveShortcutAction({ ...baseEvent, key: " ", code: "Space", ctrlKey: true }),
    null,
  );
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: " ",
      code: "Space",
      defaultPrevented: true,
    }),
    null,
  );

  assert.equal(resolveShortcutAction({ ...baseEvent, key: "n" }), "next_track");
  assert.equal(resolveShortcutAction({ ...baseEvent, key: "N" }), "next_track");
  assert.equal(resolveShortcutAction({ ...baseEvent, key: "p" }), "prev_track");
  assert.equal(resolveShortcutAction({ ...baseEvent, key: "j" }), "next_tab");
  assert.equal(resolveShortcutAction({ ...baseEvent, key: "k" }), "prev_tab");
  assert.equal(
    resolveShortcutAction({ ...baseEvent, key: "j", metaKey: true }),
    null,
  );
  assert.equal(
    resolveShortcutAction({ ...baseEvent, key: "n", isEditableTarget: true }),
    null,
  );
  assert.equal(
    resolveShortcutAction({ ...baseEvent, key: "?", shiftKey: true }),
    "toggle_help",
  );
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: "?",
      shiftKey: true,
      isEditableTarget: true,
    }),
    null,
  );

  // Expanded player allows audio controls & help modal, suppresses background tab switching
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: " ",
      code: "Space",
      activeDialog: "expanded_player",
    }),
    "toggle_play_pause",
  );
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: "n",
      activeDialog: "expanded_player",
    }),
    "next_track",
  );
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: "j",
      activeDialog: "expanded_player",
    }),
    null,
  );

  // Blocking modal dialogs suppress all background shortcuts
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: "n",
      activeDialog: "other_modal",
    }),
    null,
  );
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: "Escape",
      activeDialog: "shortcuts_help",
    }),
    "close_help",
  );
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: "?",
      shiftKey: true,
      activeDialog: "shortcuts_help",
    }),
    "close_help",
  );
  assert.equal(
    resolveShortcutAction({
      ...baseEvent,
      key: " ",
      code: "Space",
      activeDialog: "shortcuts_help",
    }),
    null,
  );

  // 4. Thinking-level sanitization for Gemini model compatibility
  assert.equal(
    sanitizeThinkingLevelForModel(ThinkingLevel.MINIMAL, "gemini-4-hydrogen", "test"),
    ThinkingLevel.LOW,
  );
  assert.equal(
    sanitizeThinkingLevelForModel(ThinkingLevel.XHIGH, "gemini-4-argon", "test"),
    ThinkingLevel.HIGH,
  );
  assert.equal(
    sanitizeThinkingLevelForModel(ThinkingLevel.XHIGH, "gemini-3-flash", "test"),
    ThinkingLevel.HIGH,
  );
  assert.equal(
    sanitizeThinkingLevelForModel(ThinkingLevel.XHIGH, "gemini-4-neon", "test"),
    ThinkingLevel.XHIGH,
  );
  assert.equal(
    sanitizeThinkingLevelForModel(ThinkingLevel.XHIGH, "gemini-4-hydrogen", "test"),
    ThinkingLevel.XHIGH,
  );

  // 5. Sync tombstone pruning (90-day TTL, deduplication keeping newest, 1000-entry cap)
  const fixedNow = Date.parse("2026-12-06T00:00:00.000Z");
  const ninetyOneDaysAgo = new Date(fixedNow - 91 * 24 * 60 * 60 * 1000).toISOString();
  const thirtySecondsAgo = new Date(fixedNow - 30 * 1000).toISOString();
  const twoDaysAgo = new Date(fixedNow - 2 * 24 * 60 * 60 * 1000).toISOString();
  const bulkTombstones = [
    { id: "expired-old", deletedAt: ninetyOneDaysAgo },
    { id: "dup-id", deletedAt: twoDaysAgo },
    { id: "dup-id", deletedAt: thirtySecondsAgo },
    ...Array.from({ length: 1005 }, (_, i) => ({
      id: `bulk-${i}`,
      deletedAt: new Date(fixedNow - (i + 1) * 60 * 1000).toISOString(),
    })),
  ];
  const pruned = pruneSyncTombstones(bulkTombstones, fixedNow);
  assert.equal(pruned.length, 1000);
  assert.equal(pruned.some((t) => t.id === "expired-old"), false);
  const dupEntries = pruned.filter((t) => t.id === "dup-id");
  assert.equal(dupEntries.length, 1);
  assert.equal(dupEntries[0].deletedAt, thirtySecondsAgo);
  assert.ok(Date.parse(pruned[0].deletedAt) >= Date.parse(pruned[pruned.length - 1].deletedAt));
}

async function runServerSitTests() {
  const originalCwd = process.cwd();
  const prevAiUserLimit = process.env.AI_USER_LIMIT_PER_MIN;
  const prevAiRouteLimit = process.env.AI_ROUTE_LIMIT_PER_MIN;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "commutenews-sit-"));
  process.env.NODE_ENV = "test";
  process.env.AI_USER_LIMIT_PER_MIN = "50";
  process.env.AI_ROUTE_LIMIT_PER_MIN = "50";
  process.chdir(tmpDir);

  let server: http.Server | null = null;
  let closeApp: (() => Promise<void>) | null = null;

  try {
    const created = await createApp({ dataDir: path.join(tmpDir, "data") });
    const app = created.app;
    closeApp = created.close;

    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. x-powered-by disabled, /healthz ok, & /api/* 404 returns JSON
    const healthRes = await fetch(`${baseUrl}/healthz`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { status: string; storage: string };
    assert.equal(healthJson.status, "ok");
    assert.equal(healthJson.storage, "ok");

    const notFoundRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(notFoundRes.status, 404);
    assert.equal(notFoundRes.headers.get("x-powered-by"), null);
    assert.match(notFoundRes.headers.get("content-type") || "", /application\/json/);

    // 2. Auth path-traversal & password bounds
    const traversalReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "../evil", password: "ValidPassword123!" }),
    });
    assert.equal(traversalReg.status, 400);

    const shortPwReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "commuter1", password: "short" }),
    });
    assert.equal(shortPwReg.status, 400);

    const longPwReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "commuter1", password: "a".repeat(300) }),
    });
    assert.equal(longPwReg.status, 400);

    // 3. Successful register -> duplicate conflict -> login
    const validReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "commuter_1", password: "SecurePassword!99" }),
    });
    assert.equal(validReg.status, 200);
    const regBody = (await validReg.json()) as { username: string; token: string };
    assert.equal(regBody.username, "commuter_1");
    assert.ok(regBody.token.includes("."));

    const dupReg = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "commuter_1", password: "SecurePassword!99" }),
    });
    assert.equal(dupReg.status, 409);

    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "commuter_1", password: "WrongPassword!99" }),
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "commuter_1", password: "SecurePassword!99" }),
    });
    assert.equal(goodLogin.status, 200);
    const loginBody = (await goodLogin.json()) as { username: string; token: string };
    assert.equal(loginBody.username, "commuter_1");

    // 4. Sync auth & payload validation & round-trip
    const unauthSync = await fetch(`${baseUrl}/api/sync/get`);
    assert.equal(unauthSync.status, 401);

    const badTokenSync = await fetch(`${baseUrl}/api/sync/get`, {
      headers: { Authorization: "Bearer tampered.token" },
    });
    assert.equal(badTokenSync.status, 401);
    assert.match(badTokenSync.headers.get("www-authenticate") || "", /Bearer/);

    const invalidSyncPayload = await fetch(`${baseUrl}/api/sync/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ invalid: true }),
    });
    assert.equal(invalidSyncPayload.status, 400);

    const malformedItemSyncPayload = await fetch(`${baseUrl}/api/sync/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({
        baseRev: 0,
        data: {
          articles: [{ bad: true }],
          playlists: [],
          progress: [],
          queue: [],
          preferences: {},
        },
      }),
    });
    assert.equal(malformedItemSyncPayload.status, 400);

    const samplePayload = {
      articles: [],
      playlists: [],
      progress: [],
      preferences: {
        summaryLength: "medium",
        summaryTone: "engaging",
        voiceName: "Zephyr",
        playbackSpeed: 1,
        theme: "dark",
      },
      queue: ["seed-1"],
    };

    const saveSync = await fetch(`${baseUrl}/api/sync/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ baseRev: 0, data: samplePayload }),
    });
    assert.equal(saveSync.status, 200);
    const saveBody = (await saveSync.json()) as { rev: number; updatedAt: string };
    assert.equal(saveBody.rev, 1);

    const staleSaveSync = await fetch(`${baseUrl}/api/sync/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ baseRev: 0, data: samplePayload }),
    });
    assert.equal(staleSaveSync.status, 409);
    const conflictBody = (await staleSaveSync.json()) as {
      code: string;
      serverRev: number;
      snapshot: typeof samplePayload;
    };
    assert.equal(conflictBody.code, "SYNC_CONFLICT");
    assert.equal(conflictBody.serverRev, 1);
    assert.deepEqual(conflictBody.snapshot.queue, ["seed-1"]);

    const getSync = await fetch(`${baseUrl}/api/sync/get`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.equal(getSync.status, 200);
    const synced = (await getSync.json()) as {
      rev: number;
      updatedAt: string;
      data: typeof samplePayload;
    };
    assert.equal(synced.rev, 1);
    assert.deepEqual(synced.data.queue, ["seed-1"]);

    // 5. Unauthenticated AI routes fail closed with 401
    for (const aiEndpoint of [
      "/api/articles/extract",
      "/api/articles/summarize",
      "/api/articles/search-news",
      "/api/articles/tts",
    ]) {
      const unauthAiRes = await fetch(`${baseUrl}${aiEndpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(
        unauthAiRes.status,
        401,
        `Expected 401 on unauthenticated ${aiEndpoint}, got ${unauthAiRes.status}`,
      );
    }

    // 6. SSRF protection across IPv4, IPv6, metadata hostnames, and non-HTTP schemes
    const ssrfTargets = [
      "file:///etc/passwd",
      "http://127.0.0.1:3000/api/sync/get",
      "http://[::1]:3000/api/sync/get",
      "http://[::ffff:127.0.0.1]/",
      "http://169.254.169.254/latest/meta-data/",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://10.0.0.1/",
      "http://192.168.1.1/",
      "http://100.64.0.1/",
      "http://nonexistent.invalid-commutebrief-test-host.example/article",
    ];

    for (const target of ssrfTargets) {
      const ssrfRes = await fetch(`${baseUrl}/api/articles/extract`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${loginBody.token}`,
        },
        body: JSON.stringify({ url: target }),
      });
      assert.equal(
        ssrfRes.status,
        400,
        `Expected 400 SSRF block for ${target}, got ${ssrfRes.status}`,
      );
    }

    // 7. Input length validation on AI routes
    const oversizedUrl = await fetch(`${baseUrl}/api/articles/extract`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ url: `https://example.com/${"a".repeat(2000)}` }),
    });
    assert.equal(oversizedUrl.status, 400);

    const oversizedText = await fetch(`${baseUrl}/api/articles/summarize`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ text: "a".repeat(20001) }),
    });
    assert.equal(oversizedText.status, 413);

    const oversizedQuery = await fetch(`${baseUrl}/api/articles/search-news`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ query: "q".repeat(201) }),
    });
    assert.equal(oversizedQuery.status, 400);

    const oversizedTts = await fetch(`${baseUrl}/api/articles/tts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ text: "t".repeat(5001) }),
    });
    assert.equal(oversizedTts.status, 413);

    const badVoiceTts = await fetch(`${baseUrl}/api/articles/tts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ text: "Hello world", voiceName: "BogusVoice" }),
    });
    assert.equal(badVoiceTts.status, 400);
    const badVoiceJson = (await badVoiceTts.json()) as { code: string };
    assert.equal(badVoiceJson.code, "INVALID_VOICE");

    const badSpeedTts = await fetch(`${baseUrl}/api/articles/tts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({ text: "Hello world", voiceName: "Zephyr", speed: 5 }),
    });
    assert.equal(badSpeedTts.status, 400);

    // 8. Sync tombstone pruning & cap enforcement via POST /api/sync/save
    const nowMs = Date.now();
    const expiredTombstone = {
      id: "stale-tombstone-95d",
      deletedAt: new Date(nowMs - 95 * 24 * 60 * 60 * 1000).toISOString(),
    };
    const validTombstones = Array.from({ length: 1005 }, (_, i) => ({
      id: `art-del-${i}`,
      deletedAt: new Date(nowMs - i * 1000).toISOString(),
    }));
    const saveTombstones = await fetch(`${baseUrl}/api/sync/save`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({
        baseRev: 1,
        data: {
          ...samplePayload,
          deletedArticles: [expiredTombstone, ...validTombstones],
          deletedPlaylists: [expiredTombstone],
        },
      }),
    });
    assert.equal(saveTombstones.status, 200);

    const getTombstones = await fetch(`${baseUrl}/api/sync/get`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.equal(getTombstones.status, 200);
    const getTombstonesJson = (await getTombstones.json()) as {
      rev: number;
      data: {
        deletedArticles?: Array<{ id: string; deletedAt: string }>;
        deletedPlaylists?: Array<{ id: string; deletedAt: string }>;
      };
    };
    assert.equal(getTombstonesJson.rev, 2);
    assert.equal(getTombstonesJson.data.deletedArticles?.length, 1000);
    assert.equal(
      getTombstonesJson.data.deletedArticles?.some((t) => t.id === "stale-tombstone-95d"),
      false,
    );
    assert.equal(getTombstonesJson.data.deletedArticles?.[0]?.id, "art-del-0");
    assert.equal(getTombstonesJson.data.deletedPlaylists?.length, 0);

    // 9. Account lifecycle: change-password, logout-all, and account deletion
    const changePwRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${loginBody.token}`,
      },
      body: JSON.stringify({
        currentPassword: "SecurePassword!99",
        newPassword: "UpdatedPassword!2026",
      }),
    });
    assert.equal(changePwRes.status, 200);
    const changePwBody = (await changePwRes.json()) as {
      success: boolean;
      token: string;
    };
    assert.equal(changePwBody.success, true);
    assert.ok(changePwBody.token && changePwBody.token !== loginBody.token);

    const revokedOldTokenRes = await fetch(`${baseUrl}/api/sync/get`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.equal(revokedOldTokenRes.status, 401);
    const revokedOldJson = (await revokedOldTokenRes.json()) as { code: string };
    assert.equal(revokedOldJson.code, "TOKEN_REVOKED");

    const newTokenSyncRes = await fetch(`${baseUrl}/api/sync/get`, {
      headers: { Authorization: `Bearer ${changePwBody.token}` },
    });
    assert.equal(newTokenSyncRes.status, 200);

    const logoutAllRes = await fetch(`${baseUrl}/api/auth/logout-all`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${changePwBody.token}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(logoutAllRes.status, 200);

    const postLogoutAllSync = await fetch(`${baseUrl}/api/sync/get`, {
      headers: { Authorization: `Bearer ${changePwBody.token}` },
    });
    assert.equal(postLogoutAllSync.status, 401);
    const postLogoutAllJson = (await postLogoutAllSync.json()) as { code: string };
    assert.equal(postLogoutAllJson.code, "TOKEN_REVOKED");

    const reloginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "commuter_1",
        password: "UpdatedPassword!2026",
      }),
    });
    assert.equal(reloginRes.status, 200);
    const reloginBody = (await reloginRes.json()) as { token: string };

    const wrongDeleteRes = await fetch(`${baseUrl}/api/auth/account`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${reloginBody.token}`,
      },
      body: JSON.stringify({ password: "WrongPassword!2026" }),
    });
    assert.equal(wrongDeleteRes.status, 401);

    const validDeleteRes = await fetch(`${baseUrl}/api/auth/account`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${reloginBody.token}`,
      },
      body: JSON.stringify({ password: "UpdatedPassword!2026" }),
    });
    assert.equal(validDeleteRes.status, 200);

    const deletedUserLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "commuter_1",
        password: "UpdatedPassword!2026",
      }),
    });
    assert.equal(deletedUserLogin.status, 401);

    const deletedUserTokenSync = await fetch(`${baseUrl}/api/sync/get`, {
      headers: { Authorization: `Bearer ${reloginBody.token}` },
    });
    assert.equal(deletedUserTokenSync.status, 401);
  } finally {
    if (prevAiUserLimit === undefined) delete process.env.AI_USER_LIMIT_PER_MIN;
    else process.env.AI_USER_LIMIT_PER_MIN = prevAiUserLimit;
    if (prevAiRouteLimit === undefined) delete process.env.AI_ROUTE_LIMIT_PER_MIN;
    else process.env.AI_ROUTE_LIMIT_PER_MIN = prevAiRouteLimit;
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server!.close((err) => (err ? reject(err) : resolve()));
      });
    }
    if (closeApp) {
      await closeApp();
    }
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function runIsolatedModeSitTests() {
  // 10. ALLOW_ANON_AI=true + anonymous quota enforcement + mock Gemini client
  const prevAllowAnonAi = process.env.ALLOW_ANON_AI;
  const prevAiRouteLimit = process.env.AI_ROUTE_LIMIT_PER_MIN;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "commutenews-anon-sit-"));
  let anonServer: http.Server | null = null;
  let closeAnonApp: (() => Promise<void>) | null = null;

  try {
    process.env.ALLOW_ANON_AI = "true";
    process.env.AI_ROUTE_LIMIT_PER_MIN = "20";
    const mockCreated = await createApp({
      dataDir: tmpDir,
      nodeEnv: "test",
      createAiClient: () => ({
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              title: "Mock Commute Brief",
              summary: "This is a concise mock summary for anonymous AI verification.",
            }),
          }) as never,
        },
      }),
    });
    closeAnonApp = mockCreated.close;
    anonServer = await new Promise<http.Server>((resolve) => {
      const s = mockCreated.app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const anonBase = `http://127.0.0.1:${(anonServer.address() as AddressInfo).port}`;

    // Anonymous AI quota allows up to 5 requests/min per IP, then returns 429 + Retry-After
    for (let i = 0; i < 5; i++) {
      const okRes = await fetch(`${anonBase}/api/articles/summarize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Brief ${i}`,
          text: "Electric commuter rail upgrades reduce delays across regional transit lines.",
        }),
      });
      assert.equal(okRes.status, 200, `Expected anonymous summarize #${i + 1} to return 200`);
    }

    const throttledRes = await fetch(`${anonBase}/api/articles/summarize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Brief 6",
        text: "Sixth anonymous request should trigger the anonymous per-minute quota.",
      }),
    });
    assert.equal(throttledRes.status, 429);
    assert.ok(throttledRes.headers.get("retry-after"));
    const throttledBody = (await throttledRes.json()) as { code: string };
    assert.equal(throttledBody.code, "RATE_LIMIT_EXCEEDED");
  } finally {
    if (prevAllowAnonAi === undefined) delete process.env.ALLOW_ANON_AI;
    else process.env.ALLOW_ANON_AI = prevAllowAnonAi;
    if (prevAiRouteLimit === undefined) delete process.env.AI_ROUTE_LIMIT_PER_MIN;
    else process.env.AI_ROUTE_LIMIT_PER_MIN = prevAiRouteLimit;
    if (anonServer) {
      await new Promise<void>((resolve, reject) => {
        anonServer!.close((err) => (err ? reject(err) : resolve()));
      });
    }
    if (closeAnonApp) {
      await closeAnonApp();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 11. /healthz returns 503 when storage readiness check rejects
  let healthServer: http.Server | null = null;
  let closeHealthApp: (() => Promise<void>) | null = null;
  try {
    const failingStorage: StorageBackend = {
      init: async () => {},
      loadUsers: async () => new Map(),
      saveUsers: async () => {},
      readUserSync: async () => null,
      writeUserSync: async () => {},
      deleteUserSync: async () => {},
      checkHealth: async () => {
        throw new Error("Simulated storage outage");
      },
    };
    const degradedApp = await createApp({
      nodeEnv: "test",
      storage: failingStorage,
    });
    closeHealthApp = degradedApp.close;
    healthServer = await new Promise<http.Server>((resolve) => {
      const s = degradedApp.app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const healthBase = `http://127.0.0.1:${(healthServer.address() as AddressInfo).port}`;
    const degradedRes = await fetch(`${healthBase}/healthz`);
    assert.equal(degradedRes.status, 503);
    const degradedJson = (await degradedRes.json()) as {
      status: string;
      storage: string;
    };
    assert.equal(degradedJson.status, "error");
    assert.equal(degradedJson.storage, "unavailable");
  } finally {
    if (healthServer) {
      await new Promise<void>((resolve, reject) => {
        healthServer!.close((err) => (err ? reject(err) : resolve()));
      });
    }
    if (closeHealthApp) {
      await closeHealthApp();
    }
  }
}

async function main() {
  await runUnitTests();
  await runServerSitTests();
  await runIsolatedModeSitTests();
  console.log("ALL UNIT + EXPRESS SIT TESTS PASSED");
}

main().catch((err) => {
  console.error("SIT verification failed:", err);
  process.exit(1);
});
