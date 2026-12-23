import { BadRequestException } from '@nestjs/common';

export const MAX_SUBTITLE_BYTES = 1024 * 1024; // 1 MB

export const COMMON_SUBTITLE_LANGUAGES: Record<string, string> = {
  en: 'English',
  ru: 'Russian',
  ky: 'Kyrgyz',
  kk: 'Kazakh',
  uz: 'Uzbek',
  tr: 'Turkish',
  de: 'German',
  fr: 'French',
  es: 'Spanish',
  zh: 'Chinese',
};

export interface ParsedSubtitleCue {
  startSeconds: number;
  endSeconds: number;
  text: string;
}

export interface NormalizedSubtitleResult {
  vttContent: string;
  sourceFormat: 'SRT' | 'VTT';
  cueCount: number;
}

const LANGUAGE_CODE_REGEX = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i;

export function normalizeSubtitleLanguageCode(raw: string): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/_/g, '-')
    .toLowerCase();
  if (!LANGUAGE_CODE_REGEX.test(cleaned)) {
    throw new BadRequestException(
      'Invalid subtitle languageCode. Use a valid ISO code such as en, ru, ky, or en-us.',
    );
  }
  return cleaned;
}

export function resolveSubtitleLanguageLabel(
  languageCode: string,
  providedLabel?: string | null,
): string {
  const trimmed = String(providedLabel ?? '').trim();
  if (trimmed.length >= 2) {
    return trimmed.slice(0, 64);
  }
  const base = languageCode.split('-')[0];
  return COMMON_SUBTITLE_LANGUAGES[languageCode] ?? COMMON_SUBTITLE_LANGUAGES[base] ?? languageCode.toUpperCase();
}

const TIMESTAMP_REGEX = /^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d(?:\.\d{1,3})?)$/;

export function parseSubtitleTimestampToSeconds(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const match = TIMESTAMP_REGEX.exec(cleaned);
  if (!match) {
    return null;
  }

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

export function formatSecondsToVttTimestamp(totalSeconds: number): string {
  const msTotal = Math.max(0, Math.round(totalSeconds * 1000));
  const hours = Math.floor(msTotal / 3_600_000);
  const minutes = Math.floor((msTotal % 3_600_000) / 60_000);
  const seconds = Math.floor((msTotal % 60_000) / 1000);
  const ms = msTotal % 1000;
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}.${pad3(ms)}`;
}

/**
 * Strips potentially dangerous HTML/script payloads from subtitle cue lines while
 * preserving clean plain text and line breaks.
 */
export function sanitizeSubtitleCueText(rawText: string): string {
  let cleaned = String(rawText ?? '')
    .replace(/\u0000/g, '')
    .replace(
      /<\s*(script|style|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      '',
    );
  // Strip remaining HTML tags iteratively to prevent nested-tag smuggling
  let prev = '';
  while (cleaned !== prev) {
    prev = cleaned;
    cleaned = cleaned.replace(/<[^>]+>/g, '');
  }
  return cleaned
    .replace(/[<>]/g, '')
    .replace(/-->/g, '->')
    .trim();
}

export function parseVttCues(vttContent: string): ParsedSubtitleCue[] {
  const normalized = String(vttContent ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = normalized.split(/\n{2,}/);
  const cues: ParsedSubtitleCue[] = [];

  for (const rawBlock of blocks) {
    const lines = rawBlock
      .split('\n')
      .map((line) => line.trimEnd())
      .filter((line) => line.length > 0);
    if (lines.length === 0) continue;

    // Skip WEBVTT header, NOTE comments, STYLE, REGION blocks
    const firstUpper = lines[0].trim().toUpperCase();
    if (
      firstUpper.startsWith('WEBVTT') ||
      firstUpper.startsWith('NOTE') ||
      firstUpper.startsWith('STYLE') ||
      firstUpper.startsWith('REGION')
    ) {
      continue;
    }

    let timingLineIdx = -1;
    for (let i = 0; i < Math.min(lines.length, 2); i++) {
      if (lines[i].includes('-->')) {
        timingLineIdx = i;
        break;
      }
    }
    if (timingLineIdx === -1) continue;

    const timingLine = lines[timingLineIdx];
    const arrowParts = timingLine.split('-->');
    if (arrowParts.length !== 2) continue;

    const startRaw = arrowParts[0].trim();
    // Strip optional WebVTT cue settings after end timestamp (e.g., "align:start position:0%")
    const endRaw = arrowParts[1].trim().split(/\s+/)[0] ?? '';

    const startSeconds = parseSubtitleTimestampToSeconds(startRaw);
    const endSeconds = parseSubtitleTimestampToSeconds(endRaw);
    if (
      startSeconds === null ||
      endSeconds === null ||
      endSeconds <= startSeconds
    ) {
      continue;
    }

    const rawCueBlock = lines.slice(timingLineIdx + 1).join('\n');
    const sanitizedBlock = sanitizeSubtitleCueText(rawCueBlock);
    const cueLines = sanitizedBlock
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (cueLines.length === 0) continue;

    cues.push({
      startSeconds,
      endSeconds,
      text: cueLines.join('\n'),
    });
  }

  cues.sort((a, b) => a.startSeconds - b.startSeconds || a.endSeconds - b.endSeconds);
  return cues;
}

export function parseAndNormalizeSubtitles(
  rawContent: string,
  formatHint?: 'SRT' | 'VTT' | null,
  fileName?: string | null,
): NormalizedSubtitleResult {
  const text = String(rawContent ?? '');
  const byteLength = Buffer.byteLength(text, 'utf8');
  if (byteLength === 0 || text.trim().length === 0) {
    throw new BadRequestException('Subtitle content cannot be empty.');
  }
  if (byteLength > MAX_SUBTITLE_BYTES) {
    throw new BadRequestException(
      'Subtitle file exceeds the maximum allowed size of 1 MB.',
    );
  }

  const cleaned = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lowerName = String(fileName ?? '').trim().toLowerCase();

  if (lowerName && !lowerName.endsWith('.srt') && !lowerName.endsWith('.vtt')) {
    throw new BadRequestException(
      'Unsupported subtitle file format. Only .srt and .vtt files are allowed.',
    );
  }

  const isExplicitVtt =
    formatHint === 'VTT' ||
    lowerName.endsWith('.vtt') ||
    cleaned.trimStart().toUpperCase().startsWith('WEBVTT');
  const isExplicitSrt =
    formatHint === 'SRT' ||
    lowerName.endsWith('.srt') ||
    (!isExplicitVtt && /\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}/.test(cleaned));

  const sourceFormat: 'SRT' | 'VTT' = isExplicitSrt && !isExplicitVtt ? 'SRT' : 'VTT';

  const cues = parseVttCues(cleaned);
  if (cues.length === 0) {
    throw new BadRequestException(
      'No valid subtitle cues found. Please provide valid SRT or WebVTT timestamps and text (e.g. 00:00:01.000 --> 00:00:04.000).',
    );
  }

  const body = cues
    .map(
      (cue) =>
        `${formatSecondsToVttTimestamp(cue.startSeconds)} --> ${formatSecondsToVttTimestamp(cue.endSeconds)}\n${cue.text}`,
    )
    .join('\n\n');

  return {
    vttContent: `WEBVTT\n\n${body}\n`,
    sourceFormat,
    cueCount: cues.length,
  };
}
