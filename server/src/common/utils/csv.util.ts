/**
 * Neutralizes spreadsheet formula injection (CWE-1236) including leading whitespace tricks
 * and quotes RFC 4180 CSV cells cleanly.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value == null ? '' : String(value);
  const safe = /^[\s\u00A0]*[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvRow(cells: unknown[]): string {
  return cells.map(escapeCsvCell).join(',');
}
