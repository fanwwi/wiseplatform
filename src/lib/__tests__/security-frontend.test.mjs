import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  toSafeAppHref,
  toSafeDownloadUrl,
  toSafeExternalUrl,
} from "../urlSafety.js";
import { apiClient } from "../apiClient.js";

test("SEC-05 Frontend URL sanitizer rejects javascript:, data:, vbscript:, ftp:, and protocol-relative redirects", () => {
  assert.equal(toSafeExternalUrl("https://www.mit.edu/apply"), "https://www.mit.edu/apply");
  assert.equal(toSafeExternalUrl("http://localhost:4000/test"), "http://localhost:4000/test");
  assert.equal(toSafeExternalUrl("javascript:alert(1)"), null);
  assert.equal(toSafeExternalUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(toSafeExternalUrl("vbscript:msgbox(1)"), null);
  assert.equal(toSafeExternalUrl("ftp://example.com/file"), null);
  assert.equal(toSafeExternalUrl("https://user:pass@evil.example"), null);

  assert.equal(toSafeAppHref("/student/assignments?tab=1"), "/student/assignments?tab=1");
  assert.equal(toSafeAppHref("//evil.com/phish"), null);
  assert.equal(toSafeAppHref("/\\evil.com"), null);
  assert.equal(toSafeAppHref("https://evil.com"), null);
  assert.equal(toSafeAppHref("javascript:alert(document.cookie)"), null);

  assert.equal(toSafeDownloadUrl("/api/v1/documents/123/download"), "/api/v1/documents/123/download");
  assert.equal(toSafeDownloadUrl("https://storage.example/bucket/file.pdf"), "https://storage.example/bucket/file.pdf");
  assert.equal(toSafeDownloadUrl("javascript:alert(1)"), null);
});

test("SEC-08 apiClient sends HttpOnly credentials and X-Requested-With anti-CSRF header on mutations", async () => {
  const originalFetch = globalThis.fetch;
  const captured = [];
  globalThis.fetch = async (url, init = {}) => {
    captured.push({ url: String(url), method: init.method, headers: init.headers, credentials: init.credentials });
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ ok: true }),
      text: async () => '{"ok":true}',
    };
  };

  try {
    await apiClient.post("/auth/logout", {});
    assert.equal(captured[0].credentials, "include");
    assert.equal(captured[0].headers["X-Requested-With"], "WISE-Web");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Phase F Static Frontend Bundle Safety: no DOM XSS sinks and no private NEXT_PUBLIC secrets", () => {
  const srcRoot = path.resolve(process.cwd(), "src");
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(js|jsx|ts|tsx)$/.test(entry.name) && !full.includes("__tests__")) {
        files.push(full);
      }
    }
  }
  walk(srcRoot);

  const dangerousPatterns = [
    /dangerouslySetInnerHTML/,
    /\.innerHTML\s*=/,
    /\beval\s*\(/,
    /\bnew Function\s*\(/,
    /document\.write\s*\(/,
    /NEXT_PUBLIC_.*(SECRET|PASSWORD|TOKEN|KEY|DATABASE_URL)/,
  ];

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    for (const pattern of dangerousPatterns) {
      assert.equal(
        pattern.test(content),
        false,
        `Forbidden pattern ${pattern} matched in ${path.relative(process.cwd(), file)}`,
      );
    }
  }
});
