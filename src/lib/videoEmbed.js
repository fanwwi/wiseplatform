import { toSafeExternalUrl } from "./urlSafety.js";

export const TRUSTED_VIDEO_EMBED_ORIGINS = new Set([
  "https://www.youtube-nocookie.com",
  "https://www.youtube.com",
  "https://player.vimeo.com",
  "https://iframe.videodelivery.net",
]);

export const SAFE_VIDEO_IFRAME_SANDBOX =
  "allow-scripts allow-same-origin allow-presentation";

const CLOUDFLARE_UID_REGEX = /^[a-f0-9]{32}$/i;

export function isTrustedVideoEmbedOrigin(origin) {
  if (!origin || typeof origin !== "string") return false;
  if (TRUSTED_VIDEO_EMBED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return host.endsWith(".cloudflarestream.com");
  } catch {
    return false;
  }
}

/**
 * Normalizes staff video input. Accepts standard http(s) URLs and also allows
 * staff to paste a bare 32-char Cloudflare Stream video UID directly.
 */
export function normalizeVideoInputUrl(rawInput) {
  const trimmed = String(rawInput ?? "").trim();
  if (!trimmed) return null;
  if (CLOUDFLARE_UID_REGEX.test(trimmed)) {
    return `https://watch.cloudflarestream.com/${trimmed.toLowerCase()}`;
  }
  return toSafeExternalUrl(trimmed);
}

/**
 * Parses and validates an external video URL according to WISE CSP & embed security rules.
 * Used for staff authoring validation and security classification.
 * Student playback sessions are always authorized and issued by the backend
 * (`POST /learning/lessons/:lessonId/playback`) — never constructed directly from raw URLs.
 */
export function parseVideoUrl(rawUrl, clientOrigin = null) {
  const safeUrl = normalizeVideoInputUrl(rawUrl);
  if (!safeUrl) return null;

  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase();

    // Cloudflare Stream (recommended private signed video provider)
    if (
      host.endsWith(".cloudflarestream.com") ||
      host === "iframe.videodelivery.net" ||
      host === "videodelivery.net"
    ) {
      const parts = parsed.pathname.split("/").filter(Boolean);
      const vid = parts[0] || "";
      if (CLOUDFLARE_UID_REGEX.test(vid)) {
        const embedHost = host.startsWith("customer-")
          ? host
          : "iframe.videodelivery.net";
        return {
          safeUrl,
          provider: "cloudflare_stream",
          providerLabel: "Cloudflare Stream",
          videoId: vid.toLowerCase(),
          embedUrl: `https://${embedHost}/${vid.toLowerCase()}/iframe?preload=auto&letterboxColor=transparent`,
          isEmbeddable: true,
          protectionLevel: "SIGNED_PRIVATE",
          supportsSignedTokens: true,
          migrationRecommended: false,
        };
      }
    }

    if (
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtube-nocookie.com" ||
      host.endsWith(".youtube-nocookie.com")
    ) {
      let vid = parsed.searchParams.get("v");
      if (!vid) {
        const parts = parsed.pathname.split("/").filter(Boolean);
        if ((parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") && parts[1]) {
          vid = parts[1];
        }
      }
      if (vid && /^[a-zA-Z0-9_-]{6,32}$/.test(vid)) {
        const params = new URLSearchParams({
          enablejsapi: "1",
          controls: "0",
          rel: "0",
          iv_load_policy: "3",
          fs: "0",
          disablekb: "1",
          playsinline: "1",
          cc_load_policy: "0",
        });
        if (clientOrigin && /^https?:\/\//i.test(clientOrigin)) {
          params.set("origin", clientOrigin);
        }
        return {
          safeUrl,
          provider: "youtube",
          providerLabel: "YouTube",
          videoId: vid,
          embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?${params.toString()}`,
          isEmbeddable: true,
          protectionLevel: "PRIVACY_ENHANCED_EMBED",
          supportsSignedTokens: false,
          migrationRecommended: true,
        };
      }
    }

    if (host === "youtu.be") {
      const vid = parsed.pathname.replace(/^\//, "").split("/")[0];
      if (vid && /^[a-zA-Z0-9_-]{6,32}$/.test(vid)) {
        const params = new URLSearchParams({
          enablejsapi: "1",
          controls: "0",
          rel: "0",
          iv_load_policy: "3",
          fs: "0",
          disablekb: "1",
          playsinline: "1",
          cc_load_policy: "0",
        });
        if (clientOrigin && /^https?:\/\//i.test(clientOrigin)) {
          params.set("origin", clientOrigin);
        }
        return {
          safeUrl,
          provider: "youtube",
          providerLabel: "YouTube",
          videoId: vid,
          embedUrl: `https://www.youtube-nocookie.com/embed/${vid}?${params.toString()}`,
          isEmbeddable: true,
          protectionLevel: "PRIVACY_ENHANCED_EMBED",
          supportsSignedTokens: false,
          migrationRecommended: true,
        };
      }
    }

    if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
      const match = parsed.pathname.match(/\/(?:video\/)?(\d{4,20})(?:\/([a-zA-Z0-9]{6,32}))?/);
      if (match?.[1]) {
        const params = new URLSearchParams({
          api: "1",
          dnt: "1",
          title: "0",
          byline: "0",
          portrait: "0",
          badge: "0",
          vimeo_logo: "0",
          pip: "0",
        });
        const privacyHash = parsed.searchParams.get("h") || match[2];
        if (privacyHash && /^[a-zA-Z0-9]{6,32}$/.test(privacyHash)) {
          params.set("h", privacyHash);
        }
        return {
          safeUrl,
          provider: "vimeo",
          providerLabel: "Vimeo",
          videoId: match[1],
          embedUrl: `https://player.vimeo.com/video/${match[1]}?${params.toString()}`,
          isEmbeddable: true,
          protectionLevel: "PRIVACY_ENHANCED_EMBED",
          supportsSignedTokens: false,
          migrationRecommended: true,
        };
      }
    }

    if (host === "loom.com" || host.endsWith(".loom.com")) {
      const match = parsed.pathname.match(/\/(?:share|embed)\/([a-zA-Z0-9]{8,64})/);
      if (match?.[1]) {
        return {
          safeUrl,
          provider: "loom",
          providerLabel: "Loom",
          videoId: match[1],
          embedUrl: `https://www.loom.com/embed/${match[1]}?hide_owner=true&hide_share=true&hide_title=true&hideEmbedTopBar=true`,
          isEmbeddable: true,
          protectionLevel: "PRIVACY_ENHANCED_EMBED",
          supportsSignedTokens: false,
          migrationRecommended: true,
        };
      }
    }

    return {
      safeUrl,
      provider: "external",
      providerLabel: "External Link",
      videoId: null,
      embedUrl: null,
      isEmbeddable: false,
      protectionLevel: "UNPROTECTED_EXTERNAL",
      supportsSignedTokens: false,
      migrationRecommended: true,
    };
  } catch {
    return null;
  }
}

export function buildEmbedVideoUrl(rawUrl, clientOrigin = null) {
  return parseVideoUrl(rawUrl, clientOrigin)?.embedUrl ?? null;
}

/**
 * Parses verified-origin postMessage playback events from YouTube, Vimeo, and Cloudflare Stream embeds.
 * Returns normalized playback state updates or null for untrusted origins / unknown payloads.
 */
export function parseVideoPlayerMessage(origin, rawData) {
  if (!isTrustedVideoEmbedOrigin(origin)) return null;

  let payload = rawData;
  if (typeof rawData === "string") {
    try {
      payload = JSON.parse(rawData);
    } catch {
      return null;
    }
  }
  if (!payload || typeof payload !== "object") return null;

  // YouTube iframe postMessage protocol
  if (origin.includes("youtube")) {
    if (payload.event === "onReady") {
      return { type: "READY" };
    }
    if (payload.event === "onApiChange") {
      return { type: "API_CHANGE" };
    }
    if (payload.event === "onStateChange" && typeof payload.info === "number") {
      if (payload.info === 0) return { type: "ENDED", playerState: 0 };
      if (payload.info === 1) return { type: "PLAYING", playerState: 1 };
      if (payload.info === 2) return { type: "PAUSED", playerState: 2 };
      if (payload.info === 3) return { type: "BUFFERING", playerState: 3 };
    }
    if (payload.event === "infoDelivery" && payload.info && typeof payload.info === "object") {
      const info = payload.info;
      const currentTime =
        typeof info.currentTime === "number" ? Math.floor(info.currentTime) : undefined;
      const exactTime =
        typeof info.currentTime === "number" ? info.currentTime : undefined;
      const duration =
        typeof info.duration === "number" && info.duration > 0 ? info.duration : undefined;
      const muted = typeof info.muted === "boolean" ? info.muted : undefined;
      const volume = typeof info.volume === "number" ? info.volume : undefined;
      const playbackRate =
        typeof info.playbackRate === "number" ? info.playbackRate : undefined;

      if (info.playerState === 0) {
        return {
          type: "ENDED",
          playerState: 0,
          ...(currentTime !== undefined ? { currentTime } : {}),
          ...(exactTime !== undefined ? { exactTime } : {}),
          ...(duration !== undefined ? { duration } : {}),
        };
      }
      if (info.playerState === 1) {
        return {
          type: "PLAYING",
          playerState: 1,
          ...(currentTime !== undefined ? { currentTime } : {}),
          ...(exactTime !== undefined ? { exactTime } : {}),
          ...(duration !== undefined ? { duration } : {}),
          ...(muted !== undefined ? { muted } : {}),
          ...(volume !== undefined ? { volume } : {}),
          ...(playbackRate !== undefined ? { playbackRate } : {}),
        };
      }
      if (info.playerState === 2) {
        return {
          type: "PAUSED",
          playerState: 2,
          ...(currentTime !== undefined ? { currentTime } : {}),
          ...(exactTime !== undefined ? { exactTime } : {}),
          ...(duration !== undefined ? { duration } : {}),
        };
      }
      if (info.playerState === 3) {
        return {
          type: "BUFFERING",
          playerState: 3,
          ...(currentTime !== undefined ? { currentTime } : {}),
          ...(duration !== undefined ? { duration } : {}),
        };
      }
      if (
        currentTime !== undefined ||
        duration !== undefined ||
        muted !== undefined ||
        volume !== undefined ||
        playbackRate !== undefined
      ) {
        return {
          type: "TIME",
          ...(currentTime !== undefined ? { currentTime } : {}),
          ...(exactTime !== undefined ? { exactTime } : {}),
          ...(duration !== undefined ? { duration } : {}),
          ...(muted !== undefined ? { muted } : {}),
          ...(volume !== undefined ? { volume } : {}),
          ...(playbackRate !== undefined ? { playbackRate } : {}),
        };
      }
    }
  }

  // Vimeo player postMessage protocol
  if (origin === "https://player.vimeo.com") {
    if (payload.event === "finish" || payload.event === "ended") {
      return {
        type: "ENDED",
        currentTime:
          typeof payload.data?.seconds === "number"
            ? Math.floor(payload.data.seconds)
            : undefined,
      };
    }
    if (payload.event === "play") {
      return { type: "PLAYING" };
    }
    if (payload.event === "pause") {
      return { type: "PAUSED" };
    }
    if (payload.event === "timeupdate" && typeof payload.data?.seconds === "number") {
      return {
        type: "TIME",
        currentTime: Math.floor(payload.data.seconds),
        exactTime: payload.data.seconds,
        ...(typeof payload.data?.duration === "number"
          ? { duration: payload.data.duration }
          : {}),
      };
    }
  }

  // Cloudflare Stream iframe postMessage protocol
  if (
    origin === "https://iframe.videodelivery.net" ||
    origin.endsWith(".cloudflarestream.com")
  ) {
    const evt = payload.eventName || payload.event || payload.type;
    const rawTime =
      typeof payload.currentTime === "number"
        ? payload.currentTime
        : typeof payload.value?.currentTime === "number"
          ? payload.value.currentTime
          : undefined;
    if (evt === "ended") {
      return {
        type: "ENDED",
        ...(rawTime !== undefined ? { currentTime: Math.floor(rawTime) } : {}),
      };
    }
    if (evt === "play" || evt === "playing") {
      return {
        type: "PLAYING",
        ...(rawTime !== undefined ? { currentTime: Math.floor(rawTime) } : {}),
      };
    }
    if (evt === "pause") {
      return { type: "PAUSED" };
    }
    if (evt === "timeupdate" && rawTime !== undefined) {
      return {
        type: "TIME",
        currentTime: Math.floor(rawTime),
        exactTime: rawTime,
      };
    }
  }

  return null;
}
