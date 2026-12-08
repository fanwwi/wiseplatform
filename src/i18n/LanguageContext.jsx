"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";
import { statusTranslations, translations } from "./translations";
import { authApi } from "../lib/services/authApi";

const LANG_KEY = "wise_lang";
const LanguageContext = createContext(null);

let listeners = [];
let authenticatedForLocaleSync = false;

export function setLocaleSyncAuthenticated(isAuth, userLocale) {
  authenticatedForLocaleSync = Boolean(isAuth);
  if (isAuth && userLocale) {
    const normalized = String(userLocale).toLowerCase() === "ru" ? "ru" : "en";
    try {
      if (typeof window !== "undefined" && window.localStorage.getItem(LANG_KEY) !== normalized) {
        window.localStorage.setItem(LANG_KEY, normalized);
        document.documentElement.lang = normalized;
        emitLangChange();
      }
    } catch {
      // ignore storage errors
    }
  }
}

function emitLangChange() {
  listeners.forEach((fn) => fn());
}

function subscribe(callback) {
  listeners = [...listeners, callback];
  const onStorage = (e) => {
    if (e.key === LANG_KEY) callback();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners = listeners.filter((l) => l !== callback);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function getSnapshot() {
  if (typeof window === "undefined") return "en";
  try {
    const val = window.localStorage.getItem(LANG_KEY);
    return val === "ru" ? "ru" : "en";
  } catch {
    return "en";
  }
}

function getServerSnapshot() {
  return "en";
}

function resolvePath(obj, path) {
  return path.split(".").reduce((acc, part) => (acc ? acc[part] : undefined), obj);
}

export function LanguageProvider({ children }) {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const setLang = useCallback((nextLang) => {
    const normalized = nextLang === "ru" ? "ru" : "en";
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LANG_KEY, normalized);
        document.documentElement.lang = normalized;
      }
    } catch {
      // Ignore storage errors
    }
    emitLangChange();
    if (authenticatedForLocaleSync) {
      authApi
        .updateMyPreferences({ locale: normalized.toUpperCase() })
        .catch(() => undefined);
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === "en" ? "ru" : "en");
  }, [lang, setLang]);

  const t = useCallback(
    (key, fallback) => {
      const value =
        resolvePath(translations[lang], key) ??
        resolvePath(translations.en, key);
      if (value !== undefined) return value;
      return fallback ?? key;
    },
    [lang],
  );

  // Inline bilingual helper: tr("English text", "Русский текст")
  const tr = useCallback(
    (enText, ruText) => (lang === "ru" ? ruText : enText),
    [lang],
  );

  const translateStatus = useCallback(
    (value) => {
      if (!value) return value;
      return statusTranslations[lang]?.[value] ?? value;
    },
    [lang],
  );

  return (
    <LanguageContext.Provider
      value={{ lang, setLang, toggleLang, t, tr, translateStatus }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: "en",
      setLang: () => {},
      toggleLang: () => {},
      t: (k, f) => f ?? k,
      tr: (enText) => enText,
      translateStatus: (v) => v,
    };
  }
  return ctx;
}
