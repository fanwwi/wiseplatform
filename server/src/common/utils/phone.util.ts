const INVISIBLE_FORMAT_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const UNICODE_SPACES_RE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;
const UNICODE_DASHES_RE = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g;
const FULLWIDTH_DIGITS_RE = /[\uFF10-\uFF19]/g;

/**
 * Accepts real-world international phone numbers (7..20 digits, optional leading +,
 * spaces/hyphens/dots/parentheses, up to 40 total characters after normalization).
 */
export const PARENT_PHONE_REGEX = /^(?=([^0-9]*[0-9]){7,20})\+?[0-9\s().-]{7,40}$/;

/**
 * Sanitizes phone strings copied from WhatsApp, Telegram, iOS/macOS Contacts,
 * or spreadsheets (strips invisible bidi/zero-width markers, normalizes unicode
 * dashes/spaces/fullwidth digits, collapses whitespace).
 */
export function normalizePhoneInput(
  value: unknown,
  emptyValue: null | undefined,
): unknown {
  if (value === undefined) return undefined;
  if (value === null) return emptyValue;
  if (typeof value !== 'string') return value;

  const cleaned = value
    .replace(INVISIBLE_FORMAT_CHARS_RE, '')
    .replace(UNICODE_SPACES_RE, ' ')
    .replace(UNICODE_DASHES_RE, '-')
    .replace(/\uFF0B/g, '+')
    .replace(FULLWIDTH_DIGITS_RE, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned === '') {
    return emptyValue;
  }
  return cleaned;
}
