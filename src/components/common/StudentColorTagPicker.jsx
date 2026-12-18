"use client";

import { Tag, X } from "lucide-react";
import { useLanguage } from "../../i18n/LanguageContext";
import { GROUP_COLOR_OPTIONS, getGroupColorMeta } from "../../lib/groupColors";

/**
 * Renders a student's assigned color tag badge.
 */
export function StudentColorTagBadge({ colorTag, compact = false }) {
  const { lang } = useLanguage();
  if (!colorTag) return null;
  const meta = getGroupColorMeta(colorTag);
  const label = lang === "ru" ? meta.ru : meta.en;

  return (
    <span
      title={label}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: compact ? "2px 7px" : "3px 10px",
        borderRadius: 999,
        fontSize: compact ? 11 : 12,
        fontWeight: 700,
        background: meta.bg,
        border: `1px solid ${meta.border}`,
        color: meta.text,
        whiteSpace: "nowrap",
      }}
    >
      <span
        style={{
          width: compact ? 7 : 8,
          height: compact ? 7 : 8,
          borderRadius: "50%",
          background: meta.dot,
          flexShrink: 0,
        }}
      />
      <span>{label}</span>
    </span>
  );
}

/**
 * Interactive Student Color Tag selector palette (10 colors + Clear).
 */
export default function StudentColorTagPicker({
  value = "",
  onChange,
  disabled = false,
  compact = false,
}) {
  const { lang, tr } = useLanguage();
  const isRu = lang === "ru";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      {GROUP_COLOR_OPTIONS.map((opt) => {
        const selected = value === opt.key;
        const label = isRu ? opt.ru : opt.en;
        return (
          <button
            key={opt.key}
            type="button"
            disabled={disabled}
            onClick={() => onChange?.(selected ? null : opt.key)}
            title={label}
            aria-label={label}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              padding: compact ? "3px 8px" : "4px 10px",
              borderRadius: 999,
              border: selected ? `2px solid ${opt.dot}` : `1px solid ${opt.border}`,
              background: opt.bg,
              color: opt.text,
              fontSize: compact ? 11 : 12,
              fontWeight: selected ? 700 : 500,
              cursor: disabled ? "not-allowed" : "pointer",
              opacity: disabled ? 0.6 : 1,
              boxShadow: selected ? `0 0 0 2px ${opt.bg}` : "none",
            }}
          >
            <span
              style={{
                width: 9,
                height: 9,
                borderRadius: "50%",
                background: opt.dot,
                flexShrink: 0,
              }}
            />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
      {value && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange?.(null)}
          title={tr("Remove color tag", "Сбросить цвет")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            padding: compact ? "3px 7px" : "4px 9px",
            borderRadius: 999,
            border: "1px solid var(--wise-border)",
            background: "var(--wise-surface)",
            color: "var(--wise-muted)",
            fontSize: compact ? 11 : 12,
            cursor: disabled ? "not-allowed" : "pointer",
          }}
        >
          <X size={11} />
          <span>{tr("Clear", "Сбросить")}</span>
        </button>
      )}
      {!value && !compact && (
        <span style={{ fontSize: 11.5, color: "var(--wise-muted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
          <Tag size={11} /> {tr("No color assigned", "Цвет не назначен")}
        </span>
      )}
    </div>
  );
}
