"use client";

import { Eye, Lock, Shield } from "lucide-react";
import { useLanguage } from "../../i18n/LanguageContext";

const CONFIG = {
  staff_only: {
    icon: Lock,
    en: "Visible only to curator, mentor & admin",
    ru: "Видно только куратору, ментору и администратору",
    bg: "var(--wise-warning-bg, #fffbeb)",
    border: "var(--wise-warning-border, #fde68a)",
    color: "var(--wise-warning-text, #92400e)",
  },
  admin_only: {
    icon: Shield,
    en: "Visible only to admin",
    ru: "Видно только администратору",
    bg: "var(--wise-danger-bg, #fef2f2)",
    border: "var(--wise-danger-border, #fecaca)",
    color: "var(--wise-danger-text, #991b1b)",
  },
  student_visible: {
    icon: Eye,
    en: "Visible to student",
    ru: "Видно ученику",
    bg: "var(--wise-success-bg, #ecfdf5)",
    border: "var(--wise-success-border, #a7f3d0)",
    color: "var(--wise-success-text, #065f46)",
  },
};

/**
 * Explicit visual indicator next to Student Profile fields & notes showing who can see the data.
 * Paired with strict server-side RBAC field stripping on the backend.
 */
export default function FieldVisibilityBadge({
  visibility = "staff_only",
  labelEn,
  labelRu,
  compact = false,
}) {
  const { tr } = useLanguage();
  const meta = CONFIG[visibility] || CONFIG.staff_only;
  const Icon = meta.icon;
  const text = tr(labelEn || meta.en, labelRu || meta.ru);

  return (
    <span
      title={text}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: compact ? "1px 6px" : "2px 8px",
        borderRadius: 999,
        fontSize: compact ? 10.5 : 11,
        fontWeight: 600,
        lineHeight: 1.4,
        background: meta.bg,
        border: `1px solid ${meta.border}`,
        color: meta.color,
        whiteSpace: "nowrap",
      }}
    >
      <Icon size={compact ? 10 : 11} style={{ flexShrink: 0 }} />
      <span>{text}</span>
    </span>
  );
}
