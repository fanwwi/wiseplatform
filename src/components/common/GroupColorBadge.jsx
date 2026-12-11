"use client";

import { getGroupColorMeta } from "../../lib/groupColors";

/**
 * Accessible subgroup badge with color indicator + readable label.
 */
export default function GroupColorBadge({
  name,
  color = "BLUE",
  parentName = "",
  compact = false,
}) {
  if (!name) return null;
  const meta = getGroupColorMeta(color);
  return (
    <span
      title={parentName ? `${parentName} → ${name}` : name}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: compact ? 5 : 6,
        padding: compact ? "2px 7px" : "3px 9px",
        borderRadius: 999,
        fontSize: compact ? 11 : 12,
        fontWeight: 600,
        lineHeight: 1.35,
        background: meta.bg,
        border: `1px solid ${meta.border}`,
        color: meta.dot,
        whiteSpace: "nowrap",
        maxWidth: "100%",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: compact ? 7 : 8,
          height: compact ? 7 : 8,
          borderRadius: "50%",
          background: meta.dot,
          flexShrink: 0,
        }}
      />
      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
        {name}
      </span>
    </span>
  );
}
