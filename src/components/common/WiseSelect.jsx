"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import styles from "./WiseSelect.module.css";

/**
 * Custom styled dropdown replacement for native <select> elements.
 * Accepts options: Array<{ value: string, label: string, sublabel?: string }>
 */
export default function WiseSelect({
  value = "",
  onChange,
  options = [],
  placeholder = "Select...",
  disabled = false,
  compact = false,
  ariaLabel,
  style,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const normalized = options.map((opt) =>
    typeof opt === "string" ? { value: opt, label: opt } : opt,
  );
  const selected = normalized.find((o) => String(o.value) === String(value));

  return (
    <div
      ref={rootRef}
      className={`${styles.wrapper} ${compact ? styles.compact : ""}`}
      style={style}
    >
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`${styles.trigger} ${open ? styles.triggerOpen : ""}`}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          className={`${styles.labelText} ${
            !selected ? styles.placeholder : ""
          }`}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          size={15}
          className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`}
        />
      </button>

      {open && (
        <div className={styles.menu} role="listbox">
          {normalized.length === 0 ? (
            <div className={styles.empty}>—</div>
          ) : (
            normalized.map((opt) => {
              const isSelected = String(opt.value) === String(value);
              return (
                <button
                  key={`${opt.value}-${opt.label}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`${styles.option} ${
                    isSelected ? styles.optionSelected : ""
                  }`}
                  onClick={() => {
                    onChange?.(opt.value);
                    setOpen(false);
                  }}
                >
                  <span style={{ minWidth: 0 }}>
                    <span>{opt.label}</span>
                    {opt.sublabel && (
                      <span className={styles.optionSub}>{opt.sublabel}</span>
                    )}
                  </span>
                  {isSelected && <Check size={14} style={{ flexShrink: 0 }} />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
