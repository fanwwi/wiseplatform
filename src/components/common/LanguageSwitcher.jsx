"use client";

import { Globe } from "lucide-react";
import { useLanguage } from "../../i18n/LanguageContext";
import styles from "./LanguageSwitcher.module.css";

export default function LanguageSwitcher({ compact = false }) {
  const { lang, setLang } = useLanguage();

  return (
    <div
      className={styles.switcher}
      role="group"
      aria-label="Language switcher"
    >
      {!compact && (
        <span className={styles.globe} aria-hidden="true">
          <Globe size={14} />
        </span>
      )}
      <button
        type="button"
        onClick={() => setLang("en")}
        className={`${styles.langBtn} ${lang === "en" ? styles.langBtnActive : ""}`}
        aria-pressed={lang === "en"}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang("ru")}
        className={`${styles.langBtn} ${lang === "ru" ? styles.langBtnActive : ""}`}
        aria-pressed={lang === "ru"}
      >
        RU
      </button>
    </div>
  );
}
