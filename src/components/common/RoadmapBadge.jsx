"use client";

import { ExternalLink, Map } from "lucide-react";
import { useLanguage } from "../../i18n/LanguageContext";
import { toSafeExternalUrl } from "../../lib/urlSafety";

/**
 * Visible Roadmap status badge with two explicit states:
 * - "Roadmap Available" (when a safe http/https Roadmap URL exists)
 * - "No Roadmap" (when no valid Roadmap URL is assigned)
 *
 * Optionally renders an inline "View Roadmap" action link when a valid URL exists.
 */
export function RoadmapStatusBadge({
  roadmapUrl,
  showAction = false,
  compact = false,
}) {
  const { tr } = useLanguage();
  const safeUrl = toSafeExternalUrl(roadmapUrl);

  if (safeUrl) {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: compact ? 6 : 8,
          flexWrap: "wrap",
        }}
      >
        <span
          data-roadmap-status="available"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            padding: compact ? "2px 8px" : "4px 10px",
            borderRadius: 999,
            fontSize: compact ? 11.5 : 12,
            fontWeight: 650,
            lineHeight: 1.35,
            background: "var(--wise-success-bg)",
            border: "1px solid var(--wise-success-border)",
            color: "var(--wise-success-text)",
            whiteSpace: "nowrap",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: "var(--wise-success-dot)",
              flexShrink: 0,
            }}
          />
          <span>{tr("Roadmap Available", "Roadmap доступен")}</span>
        </span>

        {showAction && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title={safeUrl}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: compact ? "2px 8px" : "4px 10px",
              borderRadius: 8,
              fontSize: compact ? 11.5 : 12,
              fontWeight: 600,
              lineHeight: 1.35,
              background: "var(--wise-info-bg)",
              border: "1px solid var(--wise-info-border)",
              color: "var(--wise-info-text)",
              textDecoration: "none",
              whiteSpace: "nowrap",
            }}
          >
            <Map size={compact ? 11 : 12} aria-hidden="true" />
            <span>{tr("View Roadmap", "Открыть Roadmap")}</span>
            <ExternalLink size={compact ? 10 : 11} aria-hidden="true" />
          </a>
        )}
      </span>
    );
  }

  return (
    <span
      data-roadmap-status="missing"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        padding: compact ? "2px 8px" : "4px 10px",
        borderRadius: 999,
        fontSize: compact ? 11.5 : 12,
        fontWeight: 600,
        lineHeight: 1.35,
        background: "var(--wise-neutral-bg)",
        border: "1px solid var(--wise-neutral-border)",
        color: "var(--wise-neutral-text)",
        whiteSpace: "nowrap",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          background: "var(--wise-neutral-dot)",
          flexShrink: 0,
        }}
      />
      <span>{tr("No Roadmap", "Нет Roadmap")}</span>
    </span>
  );
}

/**
 * Standalone "View Roadmap" button/link for profile headers and cards.
 * Renders nothing if no safe HTTP/HTTPS URL is present.
 */
export function ViewRoadmapButton({
  roadmapUrl,
  className = "",
  compact = false,
}) {
  const { tr } = useLanguage();
  const safeUrl = toSafeExternalUrl(roadmapUrl);
  if (!safeUrl) return null;

  return (
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      title={safeUrl}
      className={className}
      style={
        className
          ? { textDecoration: "none" }
          : {
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: compact ? "6px 11px" : "8px 14px",
              borderRadius: 10,
              fontSize: compact ? 12.5 : 13,
              fontWeight: 600,
              background: "var(--wise-info-bg)",
              border: "1px solid var(--wise-info-border)",
              color: "var(--wise-info-text)",
              textDecoration: "none",
              whiteSpace: "nowrap",
            }
      }
    >
      <Map size={compact ? 13 : 15} aria-hidden="true" />
      <span>{tr("View Roadmap", "Открыть Roadmap")}</span>
      <ExternalLink size={compact ? 12 : 13} aria-hidden="true" />
    </a>
  );
}

export default RoadmapStatusBadge;
