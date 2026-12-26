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

function normalizeSelectedValues(values) {
  if (!Array.isArray(values)) return [];
  const seen = new Set();
  const result = [];
  for (const raw of values) {
    const cleaned = String(raw || "").trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

/**
 * Multi-select Target Countries picker with checkboxes, selected tags,
 * live search/filtering, and an inline "+ Add country" action.
 */
export default function TargetCountryPicker({
  values = [],
  onChange,
  extraCountries = [],
  placeholder,
  disabled = false,
  ariaLabel,
}) {
  const { tr } = useLanguage();
  const rootRef = useRef(null);
  const searchInputRef = useRef(null);
  const addInputRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [customCountries, setCustomCountries] = useState(() => readCustomCountries());
  const [addingMode, setAddingMode] = useState(false);
  const [newCountryName, setNewCountryName] = useState("");

  const selectedValues = useMemo(() => normalizeSelectedValues(values), [values]);
  const selectedKeys = useMemo(
    () => new Set(selectedValues.map((v) => v.toLowerCase())),
    [selectedValues],
  );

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
        setSearchQuery("");
      }
    };
    const handleKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        setAddingMode(false);
        setNewCountryName("");
        setSearchQuery("");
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

    // Ensure any already-selected country on an existing student is also visible in the list
    for (const raw of selectedValues) {
      const key = raw.toLowerCase();
      if (!byKey.has(key)) {
        byKey.set(key, {
          value: raw,
          label: raw,
          searchText: key,
          isCustom: false,
        });
      }
    }

    return Array.from(byKey.values());
  }, [customCountries, extraCountries, selectedValues, tr]);

  const labelByKey = useMemo(() => {
    const map = new Map();
    for (const opt of allOptions) {
      map.set(opt.value.toLowerCase(), opt.label);
    }
    return map;
  }, [allOptions]);

  const trimmedQuery = searchQuery.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return allOptions;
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

  const toggleCountry = (countryValue) => {
    const key = countryValue.toLowerCase();
    if (selectedKeys.has(key)) {
      onChange?.(selectedValues.filter((v) => v.toLowerCase() !== key));
    } else {
      onChange?.([...selectedValues, countryValue]);
    }
  };

  const removeSelectedChip = (e, countryValue) => {
    e.stopPropagation();
    const key = countryValue.toLowerCase();
    onChange?.(selectedValues.filter((v) => v.toLowerCase() !== key));
  };

  const handleAddCountry = (rawName) => {
    const cleaned = String(rawName ?? newCountryName).trim();
    if (!cleaned) return;
    const existingOpt = allOptions.find(
      (opt) =>
        opt.value.toLowerCase() === cleaned.toLowerCase() ||
        opt.label.toLowerCase() === cleaned.toLowerCase(),
    );

    const valueToSelect = existingOpt ? existingOpt.value : cleaned;

    if (!existingOpt) {
      const nextCustom = Array.from(new Set([...customCountries, cleaned]));
      setCustomCountries(nextCustom);
      writeCustomCountries(nextCustom);
    }

    if (!selectedKeys.has(valueToSelect.toLowerCase())) {
      onChange?.([...selectedValues, valueToSelect]);
    }

    setNewCountryName("");
    setSearchQuery("");
    setAddingMode(false);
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
    selectedValues.length > 0
      ? tr("Add more...", "Добавить ещё...")
      : placeholder ||
        tr("Select or search countries...", "Выберите или найдите страны...");

  return (
    <div ref={rootRef} className={styles.wrapper}>
      <div
        className={`${styles.inputWrap} ${open ? styles.inputWrapOpen : ""} ${
          disabled ? styles.inputWrapDisabled : ""
        }`}
        onClick={() => {
          if (!disabled) {
            setOpen(true);
            searchInputRef.current?.focus();
          }
        }}
      >
        <div className={styles.chipsAndInput}>
          {selectedValues.map((country) => (
            <span key={country.toLowerCase()} className={styles.chip}>
              <span className={styles.chipText}>
                {labelByKey.get(country.toLowerCase()) || country}
              </span>
              {!disabled && (
                <button
                  type="button"
                  className={styles.chipRemove}
                  aria-label={tr(`Remove ${country}`, `Убрать ${country}`)}
                  onClick={(e) => removeSelectedChip(e, country)}
                >
                  <X size={11} />
                </button>
              )}
            </span>
          ))}
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            disabled={disabled}
            aria-label={ariaLabel || tr("Target Countries", "Целевые страны")}
            placeholder={inputPlaceholder}
            maxLength={100}
            className={styles.input}
            onFocus={() => {
              if (!disabled) setOpen(true);
            }}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (!open) setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !searchQuery && selectedValues.length > 0) {
                onChange?.(selectedValues.slice(0, -1));
              } else if (e.key === "Enter" && trimmedQuery) {
                e.preventDefault();
                if (filteredOptions.length === 1 && queryExistsInList) {
                  toggleCountry(filteredOptions[0].value);
                  setSearchQuery("");
                } else {
                  handleAddCountry(trimmedQuery);
                }
              }
            }}
          />
        </div>

        <div className={styles.trailingActions}>
          {selectedValues.length > 0 && !disabled && (
            <button
              type="button"
              className={styles.iconBtn}
              title={tr("Clear all", "Очистить все")}
              aria-label={tr("Clear all countries", "Очистить все страны")}
              onClick={(e) => {
                e.stopPropagation();
                onChange?.([]);
                setSearchQuery("");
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
            onClick={(e) => {
              e.stopPropagation();
              setOpen((prev) => !prev);
            }}
          >
            <ChevronDown
              size={15}
              className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`}
            />
          </button>
        </div>
      </div>

      {open && !disabled && (
        <div className={styles.menu} role="listbox" aria-multiselectable="true">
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
                const isSelected = selectedKeys.has(opt.value.toLowerCase());
                return (
                  <div
                    key={opt.value}
                    role="option"
                    aria-selected={isSelected}
                    className={`${styles.option} ${
                      isSelected ? styles.optionSelected : ""
                    }`}
                    onClick={() => toggleCountry(opt.value)}
                  >
                    <span className={styles.optionLeft}>
                      <span
                        className={`${styles.checkbox} ${
                          isSelected ? styles.checkboxChecked : ""
                        }`}
                        aria-hidden="true"
                      >
                        {isSelected && <Check size={11} strokeWidth={3} />}
                      </span>
                      <span className={styles.optionLabel}>
                        <span>{opt.label}</span>
                        {opt.isCustom && (
                          <span className={styles.customTag}>
                            {tr("Custom", "Своя")}
                          </span>
                        )}
                      </span>
                    </span>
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
                <div className={styles.footerBottomRow}>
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
                  <button
                    type="button"
                    className={styles.doneBtn}
                    onClick={() => {
                      setOpen(false);
                      setSearchQuery("");
                    }}
                  >
                    {tr("Done", "Готово")}
                    {selectedValues.length > 0 ? ` (${selectedValues.length})` : ""}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
