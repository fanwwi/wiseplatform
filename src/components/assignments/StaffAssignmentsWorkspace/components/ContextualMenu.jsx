"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import styles from "../StaffAssignmentsWorkspace.module.css";

/**
 * Accessible contextual action menu ("...") for table/list rows.
 * Supports button actions, Next.js Link items, dividers, and Escape/click-outside dismissal.
 */
export default function ContextualMenu({ items = [], ariaLabel = "Actions" }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const visibleItems = items.filter(Boolean);
  if (visibleItems.length === 0) return null;

  return (
    <div
      ref={wrapRef}
      className={styles.menuWrap}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className={styles.iconBtn}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>

      {open && (
        <div className={styles.menuPopover} role="menu">
          {visibleItems.map((item, idx) => {
            if (item.divider) {
              return <div key={`div-${idx}`} className={styles.menuDivider} role="separator" />;
            }
            const Icon = item.icon;
            if (item.href) {
              return (
                <Link
                  key={item.key || item.label}
                  href={item.href}
                  role="menuitem"
                  className={styles.menuItem}
                  onClick={() => setOpen(false)}
                >
                  {Icon && <Icon size={14} aria-hidden="true" />}
                  <span>{item.label}</span>
                </Link>
              );
            }
            return (
              <button
                key={item.key || item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className={`${styles.menuItem} ${
                  item.danger ? styles.menuItemDanger : ""
                }`}
                onClick={() => {
                  setOpen(false);
                  item.onClick?.();
                }}
              >
                {Icon && <Icon size={14} aria-hidden="true" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
