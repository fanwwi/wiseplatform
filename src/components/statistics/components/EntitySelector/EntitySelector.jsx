"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import styles from "./EntitySelector.module.css";

/**
 * Searchable single-item backend selector (used by StudentSelector & CuratorSelector).
 */
export default function EntitySelector({
  label,
  placeholder,
  selected,
  onSelect,
  onClear,
  fetchOptions,
  emptyLabel,
  loadingLabel,
  changeLabel,
}) {
  const containerRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 220);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const list = await fetchOptions(debounced);
        if (active) setOptions(Array.isArray(list) ? list : []);
      } catch {
        if (active) setOptions([]);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [open, debounced, fetchOptions]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  return (
    <div className={styles.selector} ref={containerRef}>
      {label && <span className={styles.label}>{label}</span>}

      {selected && !open ? (
        <div className={styles.selectedPill}>
          <div className={styles.selectedInfo}>
            <span className={styles.selectedName}>{selected.name}</span>
            {selected.sublabel && (
              <span className={styles.selectedSub}>{selected.sublabel}</span>
            )}
          </div>
          <div className={styles.pillActions}>
            <button
              type="button"
              className={styles.changeBtn}
              onClick={() => {
                setQuery("");
                setOpen(true);
              }}
            >
              {changeLabel}
            </button>
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => {
                setQuery("");
                setOpen(false);
                onClear();
              }}
              aria-label="Clear selection"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.control}>
          <Search size={15} className={styles.searchIcon} />
          <input
            type="text"
            className={styles.input}
            value={query}
            placeholder={placeholder}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!open) setOpen(true);
            }}
          />
          {(query || selected) && (
            <button
              type="button"
              className={styles.clearBtn}
              onClick={() => {
                setQuery("");
                setOpen(false);
                if (!selected) return;
              }}
              aria-label="Close search"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {open && (
        <div className={styles.dropdown} role="listbox">
          {loading ? (
            <div className={styles.stateRow}>{loadingLabel}</div>
          ) : options.length === 0 ? (
            <div className={styles.stateRow}>{emptyLabel}</div>
          ) : (
            options.map((item) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={selected?.id === item.id}
                className={styles.option}
                onClick={() => {
                  onSelect(item);
                  setOpen(false);
                  setQuery("");
                }}
              >
                <span className={styles.optionMain}>
                  <span className={styles.optionName}>{item.name}</span>
                  {item.sublabel && (
                    <span className={styles.optionSub}>{item.sublabel}</span>
                  )}
                </span>
                {item.meta && <span className={styles.optionMeta}>{item.meta}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
