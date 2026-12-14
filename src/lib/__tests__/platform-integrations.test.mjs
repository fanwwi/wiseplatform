import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { statisticsApi } from "../services/statisticsApi.js";
import { learningApi } from "../services/learningApi.js";
import { googleCalendarApi } from "../services/googleCalendarApi.js";

test("statisticsApi and learningApi serialize query filters properly instead of dropping params", async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls = [];

  globalThis.fetch = async (url) => {
    calledUrls.push(String(url));
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ ok: true }),
    };
  };

  try {
    await statisticsApi.get({
      from: "2026-01-01T00:00:00.000Z",
      to: "2026-12-31T23:59:59.000Z",
      admissionCycleId: "cycle-123",
    });
    await learningApi.getModules({ includeArchived: true });
    await learningApi.getReports({ moduleId: "mod-1", status: "COMPLETED" });
    await googleCalendarApi.getConnectUrl();

    assert.equal(calledUrls.length, 4);
    const statsUrl = new URL(calledUrls[0]);
    assert.equal(statsUrl.searchParams.get("from"), "2026-01-01T00:00:00.000Z");
    assert.equal(statsUrl.searchParams.get("to"), "2026-12-31T23:59:59.000Z");
    assert.equal(statsUrl.searchParams.get("admissionCycleId"), "cycle-123");

    const modsUrl = new URL(calledUrls[1]);
    assert.equal(modsUrl.searchParams.get("includeArchived"), "true");

    const reportsUrl = new URL(calledUrls[2]);
    assert.equal(reportsUrl.searchParams.get("moduleId"), "mod-1");
    assert.equal(reportsUrl.searchParams.get("status"), "COMPLETED");

    assert.match(calledUrls[3], /\/integrations\/google-calendar\/connect$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Admin.module.css defines every class referenced by Meetings, Google Calendar, Statistics, and LMS workspaces", () => {
  const root = process.cwd();
  const css = fs.readFileSync(
    path.join(root, "src/app/admin/Admin.module.css"),
    "utf8",
  );
  const defined = new Set(
    Array.from(css.matchAll(/\.([a-zA-Z0-9_-]+)/g), (m) => m[1]),
  );

  const files = [
    "src/components/meetings/GoogleCalendarConnectCard.jsx",
    "src/components/meetings/MeetingsWorkspace.jsx",
    "src/components/statistics/StatisticsWorkspace.jsx",
    "src/components/learning/LessonsWorkspace.jsx",
  ];

  for (const rel of files) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    const used = new Set(
      Array.from(src.matchAll(/\bstyles\.([a-zA-Z0-9_]+)/g), (m) => m[1]),
    );
    const missing = [...used].filter((cls) => !defined.has(cls));
    assert.deepEqual(
      missing,
      [],
      `Undefined Admin.module.css classes in ${rel}: ${missing.join(", ")}`,
    );
  }
});

test("next.config.mjs CSP allows embedded YouTube, Vimeo, and Loom video lessons", () => {
  const nextConfigSource = fs.readFileSync(
    path.join(process.cwd(), "next.config.mjs"),
    "utf8",
  );
  assert.match(nextConfigSource, /frame-src[^"]+youtube-nocookie\.com/);
  assert.match(nextConfigSource, /frame-src[^"]+player\.vimeo\.com/);
  assert.match(nextConfigSource, /frame-src[^"]+loom\.com/);
});
