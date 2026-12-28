"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "../../i18n/ThemeContext";
import { useLanguage } from "../../i18n/LanguageContext";

export default function ThemeToggle({ compact = false }) {
  const { isDark, toggleTheme } = useTheme();
  const { tr } = useLanguage();

  const label = isDark
    ? tr("Switch to light theme", "Переключить на светлую тему")
    : tr("Switch to dark theme", "Переключить на тёмную тему");

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        height: compact ? 36 : 38,
        padding: compact ? "0 9px" : "0 12px",
        borderRadius: 8,
        border: compact ? "1px solid transparent" : "1px solid var(--wise-border)",
        background: compact ? "transparent" : "var(--wise-surface)",
        color: "var(--wise-muted)",
        fontSize: 12.5,
        fontWeight: 600,
        cursor: "pointer",
        transition: "background-color 0.15s ease, color 0.15s ease",
        flexShrink: 0,
      }}
    >
      {isDark ? <Sun size={15} /> : <Moon size={15} />}
      {!compact && (
        <span>{isDark ? tr("Light", "Светлая") : tr("Dark", "Тёмная")}</span>
      )}
    </button>
  );
}
