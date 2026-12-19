"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import { useLanguage } from "../../i18n/LanguageContext";
import styles from "./TargetCountryPicker.module.css";

const CUSTOM_COUNTRIES_STORAGE_KEY = "wise_custom_target_countries";
const CUSTOM_COUNTRIES_SYNC_EVENT = "wise:custom-target-countries-updated";

export const DEFAULT_TARGET_COUNTRIES = [
  { value: "United States", en: "United States", ru: "США" },
  { value: "United Kingdom", en: "United Kingdom", ru: "Великобритания" },
  { value: "Canada", en: "Canada", ru: "Канада" },
  { value: "Germany", en: "Germany", ru: "Германия" },
  { value: "Netherlands", en: "Netherlands", ru: "Нидерланды" },
  { value: "France", en: "France", ru: "Франция" },
  { value: "Italy", en: "Italy", ru: "Италия" },
  { value: "Spain", en: "Spain", ru: "Испания" },
  { value: "Switzerland", en: "Switzerland", ru: "Швейцария" },
  { value: "Austria", en: "Austria", ru: "Австрия" },
  { value: "Poland", en: "Poland", ru: "Польша" },
  { value: "Czech Republic", en: "Czech Republic", ru: "Чехия" },
  { value: "Australia", en: "Australia", ru: "Австралия" },
  { value: "Singapore", en: "Singapore", ru: "Сингапур" },
  { value: "South Korea", en: "South Korea", ru: "Южная Корея" },
  { value: "Japan", en: "Japan", ru: "Япония" },
  { value: "China", en: "China", ru: "Китай" },
  { value: "Hong Kong", en: "Hong Kong", ru: "Гонконг" },
  { value: "Turkey", en: "Turkey", ru: "Турция" },
  { value: "UAE", en: "UAE", ru: "ОАЭ" },
  { value: "Ireland", en: "Ireland", ru: "Ирландия" },
  { value: "Sweden", en: "Sweden", ru: "Швеция" },
  { value: "Finland", en: "Finland", ru: "Финляндия" },
];

function readCustomCountries() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_COUNTRIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => String(item || "").trim())
      .filter((item) => item.length > 0 && item.length <= 100);
  } catch {
    return [];
  }
}

function writeCustomCountries(list) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CUSTOM_COUNTRIES_STORAGE_KEY, JSON.stringify(list));
    window.dispatchEvent(new CustomEvent(CUSTOM_COUNTRIES_SYNC_EVENT));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Editable Target Country combobox with live filtering, direct free-text input,
 * and an inline "+ Add country" action to permanently add new countries to the list.
 */
export default function TargetCountryPicker({
  value = "",
  onChange,
  extraCountries = [],
  placeholder,
  disabled = false,
  ariaLabel,
}) {
  const { tr } = useLanguage();
  const rootRef = useRef(null);
  const addInputRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [customCountries, setCustomCountries] = useState(() => readCustomCountries());
  const [addingMode, setAddingMode] = useState(false);
  const [newCountryName, setNewCountryName] = useState("");

  useEffect(() => {
    const handleSync = () => {
      setCustomCountries(readCustomCountries());
    };
    window.addEventListener(CUSTOM_COUNTRIES_SYNC_EVENT, handleSync);
    window.addEventListener("storage", handleSync);
    return () => {
      window.removeEventListener(CUSTOM_COUNTRIES_SYNC_EVENT, handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const handleClickOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
        setAddingMode(false);
        setNewCountryName("");
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        setAddingMode(false);
        setNewCountryName("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (addingMode) {
      addInputRef.current?.focus();
    }
  }, [addingMode]);

  const allOptions = useMemo(() => {
    const byKey = new Map();

    for (const item of DEFAULT_TARGET_COUNTRIES) {
      byKey.set(item.value.toLowerCase(), {
        value: item.value,
        label: tr(item.en, item.ru),
        searchText: `${item.value} ${item.en} ${item.ru}`.toLowerCase(),
        isCustom: false,
      });
    }

    for (const raw of extraCountries || []) {
      const cleaned = String(raw || "").trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!byKey.has(key)) {
        byKey.set(key, {
          value: cleaned,
          label: cleaned,
          searchText: cleaned.toLowerCase(),
          isCustom: false,
        });
      }
    }

    for (const raw of customCountries) {
      const cleaned = String(raw || "").trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!byKey.has(key)) {
        byKey.set(key, {
          value: cleaned,
          label: cleaned,
          searchText: cleaned.toLowerCase(),
          isCustom: true,
        });
      }
    }

    return Array.from(byKey.values());
  }, [customCountries, extraCountries, tr]);

  const trimmedQuery = String(value || "").trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return allOptions;
    // If current value exactly matches an existing option, still show all options so changing is 1 click
    const exactMatch = allOptions.some(
      (opt) =>
        opt.value.toLowerCase() === normalizedQuery ||
        opt.label.toLowerCase() === normalizedQuery,
    );
    if (exactMatch) return allOptions;
    return allOptions.filter((opt) => opt.searchText.includes(normalizedQuery));
  }, [allOptions, normalizedQuery]);

  const queryExistsInList = useMemo(
    () =>
      Boolean(normalizedQuery) &&
      allOptions.some(
        (opt) =>
          opt.value.toLowerCase() === normalizedQuery ||
          opt.label.toLowerCase() === normalizedQuery,
      ),
    [allOptions, normalizedQuery],
  );

  const handleAddCountry = (rawName) => {
    const cleaned = String(rawName ?? newCountryName).trim();
    if (!cleaned) return;
    const exists = allOptions.find(
      (opt) =>
        opt.value.toLowerCase() === cleaned.toLowerCase() ||
        opt.label.toLowerCase() === cleaned.toLowerCase(),
    );

    if (exists) {
      onChange?.(exists.value);
    } else {
      const nextCustom = Array.from(new Set([...customCountries, cleaned]));
      setCustomCountries(nextCustom);
      writeCustomCountries(nextCustom);
      onChange?.(cleaned);
    }

    setNewCountryName("");
    setAddingMode(false);
    setOpen(false);
  };

  const handleRemoveCustomCountry = (e, countryValue) => {
    e.stopPropagation();
    const nextCustom = customCountries.filter(
      (c) => c.toLowerCase() !== countryValue.toLowerCase(),
    );
    setCustomCountries(nextCustom);
    writeCustomCountries(nextCustom);
  };

  const inputPlaceholder =
    placeholder ||
    tr("Select or type country (e.g. Netherlands)", "Выберите или введите страну (напр. Нидерланды)");

  return (
    <div ref={rootRef} className={styles.wrapper}>
      <div className={`${styles.inputWrap} ${open ? styles.inputWrapOpen : ""}`}>
        <input
          type="text"
          value={value}
          disabled={disabled}
          aria-label={ariaLabel || tr("Target Country", "Целевая страна")}
          placeholder={inputPlaceholder}
          maxLength={100}
          className={styles.input}
          onFocus={() => {
            if (!disabled) setOpen(true);
          }}
          onChange={(e) => {
            onChange?.(e.target.value);
            if (!open) setOpen(true);
          }}
        />
        {Boolean(value) && !disabled && (
          <button
            type="button"
            className={styles.iconBtn}
            title={tr("Clear", "Очистить")}
            aria-label={tr("Clear country", "Очистить страну")}
            onClick={() => {
              onChange?.("");
              setOpen(true);
            }}
          >
            <X size={14} />
          </button>
        )}
        <button
          type="button"
          disabled={disabled}
          className={styles.iconBtn}
          aria-label={tr("Toggle country list", "Открыть список стран")}
          onClick={() => setOpen((prev) => !prev)}
        >
          <ChevronDown
            size={15}
            className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`}
          />
        </button>
      </div>

      {open && !disabled && (
        <div className={styles.menu} role="listbox">
          <div className={styles.optionsList}>
            {filteredOptions.length === 0 ? (
              <div className={styles.empty}>
                {tr(
                  "No matching countries in list yet.",
                  "Страна не найдена в списке.",
                )}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected =
                  opt.value.toLowerCase() === normalizedQuery;
                return (
                  <div
                    key={opt.value}
                    role="option"
                    aria-selected={isSelected}
                    className={`${styles.option} ${
                      isSelected ? styles.optionSelected : ""
                    }`}
                    onClick={() => {
                      onChange?.(opt.value);
                      setOpen(false);
                      setAddingMode(false);
                    }}
                  >
                    <span className={styles.optionLabel}>
                      <span>{opt.label}</span>
                      {opt.isCustom && (
                        <span className={styles.customTag}>
                          {tr("Custom", "Своя")}
                        </span>
                      )}
                    </span>
                    <span className={styles.optionRight}>
                      {opt.isCustom && (
                        <button
                          type="button"
                          className={styles.removeBtn}
                          title={tr("Remove from list", "Удалить из списка")}
                          aria-label={tr("Remove country from list", "Удалить страну из списка")}
                          onClick={(e) => handleRemoveCustomCountry(e, opt.value)}
                        >
                          <X size={12} />
                        </button>
                      )}
                      {isSelected && <Check size={14} />}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          <div className={styles.footer}>
            {addingMode ? (
              <div className={styles.addRow}>
                <input
                  ref={addInputRef}
                  type="text"
                  value={newCountryName}
                  maxLength={100}
                  className={styles.addInput}
                  placeholder={tr("Country name...", "Название страны...")}
                  onChange={(e) => setNewCountryName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddCountry(newCountryName);
                    }
                  }}
                />
                <button
                  type="button"
                  className={styles.addConfirmBtn}
                  disabled={!newCountryName.trim()}
                  onClick={() => handleAddCountry(newCountryName)}
                >
                  {tr("Add", "Добавить")}
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label={tr("Cancel", "Отмена")}
                  onClick={() => {
                    setAddingMode(false);
                    setNewCountryName("");
                  }}
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div className={styles.footerActions}>
                {trimmedQuery && !queryExistsInList && (
                  <button
                    type="button"
                    className={styles.quickAddBtn}
                    onClick={() => handleAddCountry(trimmedQuery)}
                  >
                    <Plus size={14} />{" "}
                    {tr(
                      `Add "${trimmedQuery}" to list`,
                      `Добавить «${trimmedQuery}» в список`,
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className={styles.addTriggerBtn}
                  onClick={() => {
                    setNewCountryName(
                      trimmedQuery && !queryExistsInList ? trimmedQuery : "",
                    );
                    setAddingMode(true);
                  }}
                >
                  <Plus size={14} /> {tr("Add country", "Добавить страну")}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
