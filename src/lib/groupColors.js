/**
 * Controlled semantic color palette for student subgroups (light & dark accessible).
 */
export const GROUP_COLOR_OPTIONS = [
  { key: "BLUE", en: "Blue", ru: "Синий", dot: "#2563eb", bg: "rgba(37, 99, 235, 0.14)", border: "rgba(37, 99, 235, 0.35)", text: "#1d4ed8", darkText: "#93c5fd" },
  { key: "PURPLE", en: "Purple", ru: "Фиолетовый", dot: "#7c3aed", bg: "rgba(124, 58, 237, 0.14)", border: "rgba(124, 58, 237, 0.35)", text: "#6d28d9", darkText: "#c4b5fd" },
  { key: "GREEN", en: "Green", ru: "Зелёный", dot: "#059669", bg: "rgba(5, 150, 105, 0.14)", border: "rgba(5, 150, 105, 0.35)", text: "#047857", darkText: "#6ee7b7" },
  { key: "ORANGE", en: "Orange", ru: "Оранжевый", dot: "#ea580c", bg: "rgba(234, 88, 12, 0.14)", border: "rgba(234, 88, 12, 0.35)", text: "#c2410c", darkText: "#fdba74" },
  { key: "RED", en: "Red", ru: "Красный", dot: "#dc2626", bg: "rgba(220, 38, 38, 0.14)", border: "rgba(220, 38, 38, 0.35)", text: "#b91c1c", darkText: "#fca5a5" },
  { key: "TEAL", en: "Teal", ru: "Бирюзовый", dot: "#0d9488", bg: "rgba(13, 148, 136, 0.14)", border: "rgba(13, 148, 136, 0.35)", text: "#0f766e", darkText: "#5eead4" },
  { key: "INDIGO", en: "Indigo", ru: "Индиго", dot: "#4f46e5", bg: "rgba(79, 70, 229, 0.14)", border: "rgba(79, 70, 229, 0.35)", text: "#4338ca", darkText: "#a5b4fc" },
  { key: "PINK", en: "Pink", ru: "Розовый", dot: "#db2777", bg: "rgba(219, 39, 119, 0.14)", border: "rgba(219, 39, 119, 0.35)", text: "#be185d", darkText: "#f9a8d4" },
  { key: "AMBER", en: "Amber", ru: "Янтарный", dot: "#d97706", bg: "rgba(217, 119, 6, 0.14)", border: "rgba(217, 119, 6, 0.35)", text: "#b45309", darkText: "#fcd34d" },
  { key: "SLATE", en: "Slate", ru: "Серый", dot: "#475569", bg: "rgba(71, 85, 105, 0.14)", border: "rgba(71, 85, 105, 0.35)", text: "#334155", darkText: "#cbd5e1" },
];

const COLOR_MAP = Object.fromEntries(GROUP_COLOR_OPTIONS.map((c) => [c.key, c]));

export function getGroupColorMeta(colorKey) {
  const normalized = String(colorKey || "BLUE").trim().toUpperCase();
  return COLOR_MAP[normalized] || COLOR_MAP.BLUE;
}
