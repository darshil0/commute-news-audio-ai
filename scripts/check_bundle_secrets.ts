/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DIST_DIR = path.resolve(ROOT, "dist");
const API_KEY_PATTERN = /AIza[0-9A-Za-z_-]{35}/g;
const CLIENT_ENV_LEAK_PATTERN = /\b(GEMINI_API_KEY|TOKEN_SECRET)\b/g;

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

export function scanDistForSecrets(distDir: string = DIST_DIR): string[] {
  if (!fs.existsSync(distDir)) {
    return [`Build directory not found: ${distDir}`];
  }

  const findings: string[] = [];
  const files = walkFiles(distDir);

  for (const filePath of files) {
    const rel = path.relative(distDir, filePath).replace(/\\/g, "/");
    // Only scan text/bundle assets; binary assets won't contain readable secrets,
    // and server.cjs(.map) is the Node backend rather than the browser bundle.
    const content = fs.readFileSync(filePath, "utf-8");

    if (API_KEY_PATTERN.test(content)) {
      findings.push(`Potential Google API key literal found in dist/${rel}`);
    }
    API_KEY_PATTERN.lastIndex = 0;

    const isServerArtifact = rel === "server.cjs" || rel === "server.cjs.map";
    if (!isServerArtifact && CLIENT_ENV_LEAK_PATTERN.test(content)) {
      findings.push(`Server env identifier leaked in client bundle dist/${rel}`);
    }
    CLIENT_ENV_LEAK_PATTERN.lastIndex = 0;
  }

  return findings;
}

const isEntrypoint =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]).endsWith(path.join("scripts", "check_bundle_secrets.ts"));

if (isEntrypoint) {
  const issues = scanDistForSecrets();
  if (issues.length > 0) {
    console.error("Bundle secret check FAILED:");
    for (const issue of issues) {
      console.error(` - ${issue}`);
    }
    process.exit(1);
  }
  console.log("Bundle secret check PASSED: 0 secrets/env leaks found in dist/.");
}
