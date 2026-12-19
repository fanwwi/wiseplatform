import test from "node:test";
import assert from "node:assert/strict";

import {
  buildEmbedVideoUrl,
  parseVideoPlayerMessage,
  parseVideoUrl,
} from "../videoEmbed.js";
import { learningApi } from "../services/learningApi.js";

test("parseVideoUrl and buildEmbedVideoUrl strictly whitelist YouTube, Vimeo, and Loom embeds and reject unsafe URLs", () => {
  const ytWatch = parseVideoUrl(
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://wise.example.com",
  );
  assert.equal(ytWatch?.provider, "youtube");
  assert.equal(ytWatch?.isEmbeddable, true);
  assert.match(
    ytWatch?.embedUrl || "",
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/,
  );

  const ytShort = parseVideoUrl("https://youtu.be/abcDEF12345");
  assert.equal(ytShort?.provider, "youtube");
  assert.match(
    ytShort?.embedUrl || "",
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/abcDEF12345\?/,
  );

  const vimeo = parseVideoUrl("https://vimeo.com/987654321");
  assert.equal(vimeo?.provider, "vimeo");
  assert.match(
    vimeo?.embedUrl || "",
    /^https:\/\/player\.vimeo\.com\/video\/987654321\?.*dnt=1/,
  );

  const loom = parseVideoUrl("https://www.loom.com/share/a1b2c3d4e5f6");
  assert.equal(loom?.provider, "loom");
  assert.match(
    loom?.embedUrl || "",
    /^https:\/\/www\.loom\.com\/embed\/a1b2c3d4e5f6\?.*hide_share=true/,
  );

  // Arbitrary HTTPS domains MUST NOT become iframe embed sources
  const external = parseVideoUrl("https://cdn.example.org/videos/lesson1.mp4");
  assert.equal(external?.provider, "external");
  assert.equal(external?.isEmbeddable, false);
  assert.equal(external?.embedUrl, null);
  assert.equal(buildEmbedVideoUrl("https://cdn.example.org/videos/lesson1.mp4"), null);

  // Dangerous schemes and credentials MUST be rejected
  assert.equal(parseVideoUrl("javascript:alert(1)"), null);
  assert.equal(parseVideoUrl("data:text/html,<script>alert(1)</script>"), null);
  assert.equal(parseVideoUrl("https://user:pass@youtube.com/watch?v=abc12345"), null);
});

test("parseVideoPlayerMessage parses trusted YouTube/Vimeo events and ignores untrusted origins", () => {
  const ytEnded = parseVideoPlayerMessage(
    "https://www.youtube-nocookie.com",
    JSON.stringify({ event: "infoDelivery", info: { playerState: 0, currentTime: 120.7 } }),
  );
  assert.equal(ytEnded?.type, "ENDED");
  assert.equal(ytEnded?.currentTime, 120);

  assert.deepEqual(
    parseVideoPlayerMessage(
      "https://player.vimeo.com",
      JSON.stringify({ event: "finish", data: { seconds: 95.4 } }),
    ),
    { type: "ENDED", currentTime: 95 },
  );

  // Untrusted origin must be ignored
  assert.equal(
    parseVideoPlayerMessage(
      "https://evil.example.com",
      JSON.stringify({ event: "finish", data: { seconds: 95 } }),
    ),
    null,
  );
});

test("learningApi sends module access payloads, multi-video lesson payloads, videoId progress, and NO_ACCESS report filters", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];

  globalThis.fetch = async (url, init = {}) => {
    calls.push({
      url: String(url),
      method: init.method || "GET",
      body: init.body ? JSON.parse(init.body) : null,
    });
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ ok: true }),
    };
  };

  try {
    await learningApi.getModule("mod-1");
    await learningApi.getModuleStages("mod-1");
    await learningApi.createModule({
      title: "Restricted Module",
      accessMode: "RESTRICTED",
      groupIds: ["grp-1"],
      subgroupIds: ["sub-1"],
      studentIds: ["stu-1"],
    });
    await learningApi.updateLesson("les-1", {
      title: "Multi Video Lesson",
      videos: [
        { id: "v1", title: "Part 1", externalVideoUrl: "https://youtu.be/abc12345" },
        { title: "Part 2", externalVideoUrl: "https://vimeo.com/1234567" },
      ],
    });
    await learningApi.recordProgress("les-1", {
      videoId: "v1",
      watchedSeconds: 300,
      markCompleted: true,
      completionSource: "STUDENT_CONFIRMED",
    });
    await learningApi.getReports({
      moduleId: "mod-1",
      status: "NO_ACCESS",
    });

    assert.equal(calls.length, 6);
    assert.match(calls[0].url, /\/learning\/modules\/mod-1$/);
    assert.match(calls[1].url, /\/learning\/modules\/mod-1\/stages$/);
    assert.equal(calls[2].method, "POST");
    assert.equal(calls[2].body.accessMode, "RESTRICTED");
    assert.deepEqual(calls[2].body.groupIds, ["grp-1"]);
    assert.deepEqual(calls[2].body.subgroupIds, ["sub-1"]);
    assert.deepEqual(calls[2].body.studentIds, ["stu-1"]);

    assert.equal(calls[3].method, "PATCH");
    assert.equal(calls[3].body.videos.length, 2);
    assert.equal(calls[3].body.videos[0].id, "v1");

    assert.equal(calls[4].method, "POST");
    assert.equal(calls[4].body.videoId, "v1");
    assert.equal(calls[4].body.completionSource, "STUDENT_CONFIRMED");

    const reportUrl = new URL(calls[5].url);
    assert.equal(reportUrl.searchParams.get("status"), "NO_ACCESS");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
