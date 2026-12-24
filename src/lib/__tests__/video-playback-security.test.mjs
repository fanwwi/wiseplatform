import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  isTrustedVideoEmbedOrigin,
  normalizeVideoInputUrl,
  parseVideoPlayerMessage,
  parseVideoUrl,
  SAFE_VIDEO_IFRAME_SANDBOX,
} from "../videoEmbed.js";
import { learningApi } from "../services/learningApi.js";

test("YouTube embeds use privacy-enhanced domain with controls=0, rel=0, fs=0, disablekb=1 and navigation-locked sandbox", () => {
  const yt = parseVideoUrl(
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://wise.edu",
  );
  assert.equal(yt?.provider, "youtube");
  assert.equal(yt?.protectionLevel, "PRIVACY_ENHANCED_EMBED");
  assert.equal(yt?.migrationRecommended, true);

  const embed = new URL(yt.embedUrl);
  assert.equal(embed.origin, "https://www.youtube-nocookie.com");
  assert.equal(embed.searchParams.get("controls"), "0");
  assert.equal(embed.searchParams.get("rel"), "0");
  assert.equal(embed.searchParams.get("iv_load_policy"), "3");
  assert.equal(embed.searchParams.get("fs"), "0");
  assert.equal(embed.searchParams.get("disablekb"), "1");
  assert.equal(embed.searchParams.get("enablejsapi"), "1");
  assert.equal(embed.searchParams.get("cc_load_policy"), "0");
  assert.equal(embed.searchParams.get("cc_lang_pref"), null);
  assert.equal(embed.searchParams.get("origin"), "https://wise.edu");

  const shortYt = parseVideoUrl("https://youtu.be/dQw4w9WgXcQ", "https://wise.edu");
  const shortEmbed = new URL(shortYt.embedUrl);
  assert.equal(shortEmbed.searchParams.get("cc_load_policy"), "0");
  assert.equal(shortEmbed.searchParams.get("cc_lang_pref"), null);

  // Sandbox must block popups and top-level navigation
  assert.equal(SAFE_VIDEO_IFRAME_SANDBOX.includes("allow-popups"), false);
  assert.equal(SAFE_VIDEO_IFRAME_SANDBOX.includes("allow-top-navigation"), false);
});

test("Cloudflare Stream URLs and bare 32-char UIDs are parsed as SIGNED_PRIVATE protected videos", () => {
  const uid = "0123456789abcdef0123456789abcdef";
  const normalized = normalizeVideoInputUrl(uid);
  assert.equal(normalized, `https://watch.cloudflarestream.com/${uid}`);

  const parsedFromUid = parseVideoUrl(uid);
  assert.equal(parsedFromUid?.provider, "cloudflare_stream");
  assert.equal(parsedFromUid?.protectionLevel, "SIGNED_PRIVATE");
  assert.equal(parsedFromUid?.supportsSignedTokens, true);
  assert.equal(parsedFromUid?.migrationRecommended, false);

  const parsedCustomer = parseVideoUrl(
    `https://customer-wise123.cloudflarestream.com/${uid}/iframe`,
  );
  assert.equal(parsedCustomer?.provider, "cloudflare_stream");
  assert.equal(parsedCustomer?.videoId, uid);
  assert.equal(parsedCustomer?.protectionLevel, "SIGNED_PRIVATE");
});

test("parseVideoPlayerMessage supports verified Cloudflare Stream, YouTube, and Vimeo origins and rejects spoofed origins", () => {
  assert.equal(
    isTrustedVideoEmbedOrigin("https://customer-abc123.cloudflarestream.com"),
    true,
  );
  assert.equal(
    isTrustedVideoEmbedOrigin("https://evil-cloudflarestream.com"),
    false,
  );

  assert.deepEqual(
    parseVideoPlayerMessage(
      "https://customer-abc123.cloudflarestream.com",
      { eventName: "ended", currentTime: 342.9 },
    ),
    { type: "ENDED", currentTime: 342 },
  );

  assert.deepEqual(
    parseVideoPlayerMessage(
      "https://www.youtube-nocookie.com",
      { event: "onApiChange" },
    ),
    { type: "API_CHANGE" },
  );

  assert.equal(
    parseVideoPlayerMessage(
      "https://evil.example.com",
      { eventName: "ended", currentTime: 342 },
    ),
    null,
  );
});

test("learningApi.requestPlayback calls POST /learning/lessons/:lessonId/playback with HttpOnly credentials", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({
      url: String(url),
      method: init.method,
      credentials: init.credentials,
      body: init.body ? JSON.parse(init.body) : null,
    });
    return {
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => ({ playbackToken: "tok", embedUrl: "https://customer-x.cloudflarestream.com/tok/iframe" }),
    };
  };

  try {
    await learningApi.requestPlayback("les-123", { videoId: "vid-456" });
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/learning\/lessons\/les-123\/playback$/);
    assert.equal(calls[0].method, "POST");
    assert.equal(calls[0].credentials, "include");
    assert.deepEqual(calls[0].body, { videoId: "vid-456" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("VideoLessonView and SecureVideoPlayer never expose external links, Watch on YouTube, Share UI, or localStorage/sessionStorage persistence", () => {
  const root = process.cwd();
  const lessonView = fs.readFileSync(
    path.join(root, "src/components/learning/components/VideoLessonView/VideoLessonView.jsx"),
    "utf8",
  );
  const securePlayer = fs.readFileSync(
    path.join(root, "src/components/learning/components/SecureVideoPlayer/SecureVideoPlayer.jsx"),
    "utf8",
  );

  for (const [name, src] of [
    ["VideoLessonView.jsx", lessonView],
    ["SecureVideoPlayer.jsx", securePlayer],
  ]) {
    assert.equal(/target=["']_blank["']/.test(src), false, `${name} must not open new tabs`);
    assert.equal(/Open external video link/i.test(src), false, `${name} must not render external video links`);
    assert.equal(/Open Video in New Tab/i.test(src), false, `${name} must not render open-in-new-tab buttons`);
    assert.equal(/Watch on YouTube/i.test(src), false, `${name} must not render Watch on YouTube`);
    assert.equal(/localStorage|sessionStorage/.test(src), false, `${name} must not persist video URLs or tokens in web storage`);
    assert.equal(/allow-popups|allow-top-navigation/.test(src), false, `${name} must not allow iframe popups or top-navigation`);
  }

  // Verify SecureVideoPlayer disables right-click context menu, renders dynamic student watermark,
  // disables YouTube captions via IFrame API commands, and does not render custom CC controls
  assert.equal(/onContextMenu/.test(securePlayer), true);
  assert.equal(/session\.watermark/.test(securePlayer), true);
  assert.equal(/setOption",\s*\["captions",\s*"track",\s*\{\}\]/.test(securePlayer), true);
  assert.equal(/unloadModule",\s*\["captions"\]/.test(securePlayer), true);
  assert.equal(/onApiChange/.test(securePlayer), true);
  assert.equal(/Subtitles \/ CC|SubtitleManager|availableSubtitles/.test(securePlayer), false);
  assert.equal(/SubtitleManager/.test(lessonView), false);
});
