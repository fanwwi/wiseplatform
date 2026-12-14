import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { statisticsApi } from "../services/statisticsApi.js";
import { learningApi } from "../services/learningApi.js";
import { googleCalendarApi } from "../services/googleCalendarApi.js";
import {
  SEMANTIC_COLOR_TOKENS,
  getSemanticColorForStatus,
} from "../semanticColors.js";

test("statisticsApi and learningApi serialize query filters including individual studentId/curatorId and stageId/lessonId", async () => {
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
      studentId: "stu-individual-1",
    });
    await statisticsApi.get({ curatorId: "cur-individual-2" });
    await learningApi.getModules({ includeArchived: true });
    await learningApi.getReports({
      moduleId: "mod-1",
      stageId: "stage-2",
      lessonId: "lesson-3",
      curatorId: "cur-4",
      status: "COMPLETED",
    });
    await googleCalendarApi.getConnectUrl();

    assert.equal(calledUrls.length, 5);
    const stuStatsUrl = new URL(calledUrls[0]);
    assert.equal(stuStatsUrl.searchParams.get("studentId"), "stu-individual-1");
    assert.equal(stuStatsUrl.searchParams.get("from"), "2026-01-01T00:00:00.000Z");

    const curStatsUrl = new URL(calledUrls[1]);
    assert.equal(curStatsUrl.searchParams.get("curatorId"), "cur-individual-2");

    const modsUrl = new URL(calledUrls[2]);
    assert.equal(modsUrl.searchParams.get("includeArchived"), "true");

    const reportsUrl = new URL(calledUrls[3]);
    assert.equal(reportsUrl.searchParams.get("moduleId"), "mod-1");
    assert.equal(reportsUrl.searchParams.get("stageId"), "stage-2");
    assert.equal(reportsUrl.searchParams.get("lessonId"), "lesson-3");
    assert.equal(reportsUrl.searchParams.get("curatorId"), "cur-4");
    assert.equal(reportsUrl.searchParams.get("status"), "COMPLETED");

    assert.match(calledUrls[4], /\/integrations\/google-calendar\/connect$/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Semantic color tokens include Teal (meetings), Amber (requires check), and Orange (revision required)", () => {
  assert.ok(SEMANTIC_COLOR_TOKENS.TEAL);
  assert.ok(SEMANTIC_COLOR_TOKENS.AMBER);
  assert.ok(SEMANTIC_COLOR_TOKENS.ORANGE);
  assert.equal(getSemanticColorForStatus("Scheduled").key, "TEAL");
  assert.equal(getSemanticColorForStatus("Requires Check").key, "AMBER");
  assert.equal(getSemanticColorForStatus("Revision Required").key, "ORANGE");
  assert.equal(getSemanticColorForStatus("Overdue").key, "RED");
  assert.equal(getSemanticColorForStatus("Approved").key, "GREEN");
});

test("No double-wrapped AdminShell or CuratorShell in admin/curator sub-pages", () => {
  const root = process.cwd();
  const pages = [
    "src/app/admin/statistics/page.jsx",
    "src/app/admin/lessons/page.jsx",
    "src/app/curator/statistics/page.jsx",
    "src/app/curator/lessons/page.jsx",
  ];
  for (const rel of pages) {
    const content = fs.readFileSync(path.join(root, rel), "utf8");
    assert.doesNotMatch(content, /AdminShell|CuratorShell/, `Double shell found in ${rel}`);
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
