"use client";

import { useLanguage } from "../../i18n/LanguageContext";
import { useAuth } from "../../app/providers/AuthProvider";

function formatTimestampInTimezone(isoString, timezone, lang) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const locale = lang === "ru" ? "ru-RU" : "en-US";
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  }
}

export default function PresenceBadge({
  presence,
  lastSeenAt,
  compact = false,
}) {
  const { lang, tr } = useLanguage();
  const { user } = useAuth();
  const viewerTimezone = user?.timezone || "UTC";

  const status = presence?.status || (lastSeenAt ? "OFFLINE" : "NEVER");
  const effectiveLastSeen = presence?.lastSeenAt || lastSeenAt || null;

  let dotColor = "var(--wise-muted-2)";
  let bg = "var(--wise-neutral-bg)";
  let border = "var(--wise-neutral-border)";
  let text = "var(--wise-neutral-text)";
  let label = tr("Offline", "Не в сети");

  if (status === "ONLINE") {
    dotColor = "#10b981";
    bg = "var(--wise-success-bg)";
    border = "var(--wise-success-border)";
    text = "var(--wise-success-text)";
    label = tr("Online", "В сети");
  } else if (status === "RECENT") {
    dotColor = "#f59e0b";
    bg = "var(--wise-warning-bg)";
    border = "var(--wise-warning-border)";
    text = "var(--wise-warning-text)";
    label = tr("Last seen recently", "Был(а) недавно");
  } else if (status === "OFFLINE" && effectiveLastSeen) {
    const formatted = formatTimestampInTimezone(
      effectiveLastSeen,
      viewerTimezone,
      lang,
    );
    label = compact
      ? formatted
      : tr(`Last seen ${formatted}`, `Был(а) ${formatted}`);
  } else {
    label = tr("Never active", "Ещё не входил(а)");
  }

  return (
    <span
      title={
        effectiveLastSeen
          ? `${tr("Last active", "Последняя активность")}: ${formatTimestampInTimezone(effectiveLastSeen, viewerTimezone, lang)} (${viewerTimezone})`
          : tr("No activity recorded", "Активность не зафиксирована")
      }
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: compact ? "2px 8px" : "3px 10px",
        borderRadius: 999,
        fontSize: compact ? 11.5 : 12,
        fontWeight: 600,
        background: bg,
        border: `1px solid ${border}`,
        color: text,
        whiteSpace: "nowrap",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 7,
          height: 7,
          borderRadius: "50%",
          background: dotColor,
          flexShrink: 0,
        }}
      />
      <span>{label}</span>
    </span>
  );
}
