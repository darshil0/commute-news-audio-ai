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

import { searchAndFilterArticles, scoreArticle, tokenize } from "../src/utils/search";
import { buildAudioDataUrl } from "../src/lib/api";
import {
  getNextTabKey,
  resolveShortcutAction,
} from "../src/hooks/useKeyboardShortcuts";
import { Article } from "../src/types";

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
    const { createApp } = await import("../server");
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

async function main() {
  await runUnitTests();
  await runServerSitTests();
  console.log("ALL UNIT + EXPRESS SIT TESTS PASSED");
}

main().catch((err) => {
  console.error("SIT verification failed:", err);
  process.exit(1);
});
