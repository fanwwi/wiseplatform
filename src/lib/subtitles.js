export const COMMON_SUBTITLE_LANGUAGE_OPTIONS = [
  { code: "en", label: "English", labelRu: "Английский" },
  { code: "ru", label: "Russian", labelRu: "Русский" },
  { code: "ky", label: "Kyrgyz", labelRu: "Кыргызский" },
  { code: "kk", label: "Kazakh", labelRu: "Казахский" },
  { code: "uz", label: "Uzbek", labelRu: "Узбекский" },
  { code: "tr", label: "Turkish", labelRu: "Турецкий" },
  { code: "de", label: "German", labelRu: "Немецкий" },
  { code: "fr", label: "French", labelRu: "Французский" },
  { code: "es", label: "Spanish", labelRu: "Испанский" },
  { code: "zh", label: "Chinese", labelRu: "Китайский" },
];

export const FEATURED_SUBTITLE_LANGUAGES = [
  { code: "en", label: "English", labelRu: "Английский" },
  { code: "ru", label: "Russian", labelRu: "Русский" },
  { code: "ky", label: "Kyrgyz", labelRu: "Кыргызский" },
];

const SUBTITLE_TS_REGEX = /^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d(?:\.\d{1,3})?)$/;

export function parseSubtitleTimestamp(raw) {
  const cleaned = String(raw || "")
    .trim()
    .replace(",", ".");
  const match = SUBTITLE_TS_REGEX.exec(cleaned);
  if (!match) return null;

  const hours = match[1] !== undefined ? Number(match[1]) : 0;
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);

  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes) ||
    !Number.isFinite(seconds) ||
    hours < 0 ||
    minutes < 0 ||
    minutes >= 60 ||
    seconds < 0 ||
    seconds >= 60
  ) {
    return null;
  }

  return Math.round((hours * 3600 + minutes * 60 + seconds) * 1000) / 1000;
}

/**
 * Parses WebVTT (or SRT) text into an ordered array of `{ start, end, text }` cues.
 * Strips HTML tags defensively so subtitle rendering stays plain-text safe.
 */
export function parseSubtitleCues(vttContent) {
  if (!vttContent || typeof vttContent !== "string") return [];
  const normalized = vttContent
    .replace(/^\uFEFF/, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  const blocks = normalized.split(/\n{2,}/);
  const cues = [];

  for (const rawBlock of blocks) {
    const lines = rawBlock
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);
    if (lines.length === 0) continue;

    const firstUpper = lines[0].trim().toUpperCase();
    if (
      firstUpper.startsWith("WEBVTT") ||
      firstUpper.startsWith("NOTE") ||
      firstUpper.startsWith("STYLE") ||
      firstUpper.startsWith("REGION")
    ) {
      continue;
    }

    let timingIdx = -1;
    for (let i = 0; i < Math.min(lines.length, 2); i++) {
      if (lines[i].includes("-->")) {
        timingIdx = i;
        break;
      }
    }
    if (timingIdx === -1) continue;

    const parts = lines[timingIdx].split("-->");
    if (parts.length !== 2) continue;

    const start = parseSubtitleTimestamp(parts[0].trim());
    const end = parseSubtitleTimestamp((parts[1].trim().split(/\s+/)[0] || "").trim());
    if (start === null || end === null || end <= start) continue;

    const rawJoined = lines
      .slice(timingIdx + 1)
      .join("\n")
      .replace(
        /<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
        "",
      );
    let stripped = rawJoined;
    let prev = "";
    while (stripped !== prev) {
      prev = stripped;
      stripped = stripped.replace(/<[^>]+>/g, "");
    }
    const text = stripped
      .replace(/[<>]/g, "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n");

    if (!text) continue;
    cues.push({ start, end, text });
  }

  cues.sort((a, b) => a.start - b.start || a.end - b.end);
  return cues;
}

export function findActiveSubtitleText(cues, currentTimeSeconds) {
  if (!Array.isArray(cues) || cues.length === 0 || !Number.isFinite(currentTimeSeconds)) {
    return "";
  }
  const active = [];
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (currentTimeSeconds >= cue.start && currentTimeSeconds <= cue.end) {
      active.push(cue.text);
    } else if (cue.start > currentTimeSeconds) {
      break;
    }
  }
  return active.join("\n");
}
