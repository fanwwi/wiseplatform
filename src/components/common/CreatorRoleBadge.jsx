"use client";

import { ShieldCheck, Sparkles, UserCheck } from "lucide-react";
import { useLanguage } from "../../i18n/LanguageContext";

/**
 * Displays the authoritative assignment creator or reviewer role + full name:
 * - Curator — [name] (Blue)
 * - Mentor — [name] (Purple)
 * - Admin — [name] (Slate/Navy)
 *
 * Never substitutes the student's assigned Curator when created by a Mentor or Admin.
 */
export default function CreatorRoleBadge({
  role,
  name = "",
  prefix = "",
  compact = false,
}) {
  const { tr } = useLanguage();
  const normalized = String(role || "").toUpperCase();

  let roleLabel = tr("Staff", "Сотрудник");
  let bg = "var(--wise-surface-alt)";
  let border = "var(--wise-border)";
  let color = "var(--wise-text-secondary)";
  let Icon = UserCheck;

  if (normalized === "CURATOR") {
    roleLabel = tr("Curator", "Куратор");
    bg = "var(--wise-info-bg)";
    border = "var(--wise-info-border)";
    color = "var(--wise-info-text)";
    Icon = UserCheck;
  } else if (normalized === "MENTOR") {
    roleLabel = tr("Mentor", "Ментор");
    bg = "var(--wise-purple-bg)";
    border = "var(--wise-purple-border)";
    color = "var(--wise-purple-text)";
    Icon = Sparkles;
  } else if (normalized === "ADMIN") {
    roleLabel = tr("Admin", "Админ");
    bg = "var(--wise-neutral-bg)";
    border = "var(--wise-border)";
    color = "var(--wise-navy)";
    Icon = ShieldCheck;
  }

  const text = name ? `${roleLabel} — ${name}` : roleLabel;

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: compact ? "2px 8px" : "3px 10px",
        borderRadius: 999,
        fontSize: compact ? 11 : 11.5,
        fontWeight: 600,
        background: bg,
        border: `1px solid ${border}`,
        color,
        whiteSpace: "nowrap",
      }}
    >
      <Icon size={compact ? 11 : 12} />
      {prefix ? `${prefix} ` : ""}
      {text}
    </span>
  );
}
