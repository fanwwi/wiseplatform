import { toSafeExternalUrl } from "./urlSafety.js";

export const TRUSTED_VIDEO_EMBED_ORIGINS = new Set([
  "https://www.youtube-nocookie.com",
  "https://www.youtube.com",
  "https://player.vimeo.com",
]);

/**
 * Parses and validates an external video URL according to WISE CSP & embed security rules.
 * Only YouTube, Vimeo, and Loom URLs produce an embeddable iframe src;
 * all other safe http(s) URLs return embedUrl: null (rendered only as safe external links).
 */
export function parseVideoUrl(rawUrl, clientOrigin = null) {
  const safeUrl = toSafeExternalUrl(rawUrl);
  if (!safeUrl) return null;

  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase();

    if (host === "youtube.com" || host.endsWith(".youtube.com")) {
      let vid = parsed.searchParams.get("v");
      if (!vid) {
        const parts = parsed.pathname.split("/").filter(Boolean);
        if ((parts[0] === "embed" || parts[0] === "shorts") && parts[1]) {
          vid = parts[1];
        }
      }
      if (vid && /^[a-zA-Z0-9_-]{6,32}$/.test(vid)) {
        const params = new URLSearchParams({ enablejsapi: "1", rel: "0" });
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
        };
      }
    }

    if (host === "youtu.be") {
      const vid = parsed.pathname.replace(/^\//, "").split("/")[0];
      if (vid && /^[a-zA-Z0-9_-]{6,32}$/.test(vid)) {
        const params = new URLSearchParams({ enablejsapi: "1", rel: "0" });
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
        };
      }
    }

    if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
      const match = parsed.pathname.match(/\/(?:video\/)?(\d{4,20})/);
      if (match?.[1]) {
        return {
          safeUrl,
          provider: "vimeo",
          providerLabel: "Vimeo",
          videoId: match[1],
          embedUrl: `https://player.vimeo.com/video/${match[1]}?api=1`,
          isEmbeddable: true,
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
          embedUrl: `https://www.loom.com/embed/${match[1]}`,
          isEmbeddable: true,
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
    };
  } catch {
    return null;
  }
}

export function buildEmbedVideoUrl(rawUrl, clientOrigin = null) {
  return parseVideoUrl(rawUrl, clientOrigin)?.embedUrl ?? null;
}

/**
 * Parses verified-origin postMessage playback events from YouTube / Vimeo embeds.
 * Returns { type: 'PLAYING' | 'ENDED' | 'TIME', currentTime?: number } or null.
 */
export function parseVideoPlayerMessage(origin, rawData) {
  if (!TRUSTED_VIDEO_EMBED_ORIGINS.has(origin)) return null;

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
    if (payload.event === "onStateChange" && typeof payload.info === "number") {
      if (payload.info === 0) return { type: "ENDED" };
      if (payload.info === 1) return { type: "PLAYING" };
    }
    if (payload.event === "infoDelivery" && payload.info && typeof payload.info === "object") {
      if (payload.info.playerState === 0) {
        return {
          type: "ENDED",
          currentTime:
            typeof payload.info.currentTime === "number"
              ? Math.floor(payload.info.currentTime)
              : undefined,
        };
      }
      if (payload.info.playerState === 1) {
        return {
          type: "PLAYING",
          currentTime:
            typeof payload.info.currentTime === "number"
              ? Math.floor(payload.info.currentTime)
              : undefined,
        };
      }
      if (typeof payload.info.currentTime === "number") {
        return {
          type: "TIME",
          currentTime: Math.floor(payload.info.currentTime),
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
    if (payload.event === "timeupdate" && typeof payload.data?.seconds === "number") {
      return {
        type: "TIME",
        currentTime: Math.floor(payload.data.seconds),
      };
    }
  }

  return null;
}
