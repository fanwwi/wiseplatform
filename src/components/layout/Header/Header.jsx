"use client";

import Link from "next/link";
import styles from "./Header.module.css";
import LanguageSwitcher from "../../common/LanguageSwitcher";
import ThemeToggle from "../../common/ThemeToggle";
import { useLanguage } from "../../../i18n/LanguageContext";

const phone = "13154030957";

const message = encodeURIComponent(
  "Hello! I'm interested in WISE and would like to learn more about your services."
);

const whatsappLink = `https://wa.me/${phone}?text=${message}`;

function ArrowIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5 12h14M12 5l7 7-7 7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Header() {
  const { t } = useLanguage();

  return (
    <header className={styles.header}>
      <div className={styles.container}>
        <Link href="/" className={styles.logo}>
          <img src="/assets/logo2.png" alt="WISE" />
        </Link>

        <nav className={styles.nav}>
          <Link href="/#about">{t("nav.about")}</Link>
          <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
            {t("nav.contact")}
          </a>
        </nav>

        <div className={styles.actions}>
          <ThemeToggle compact />
          <LanguageSwitcher />
          <Link href="/login" className={styles.register}>
            {t("nav.getStarted")}
            <ArrowIcon />
          </Link>
        </div>
      </div>
    </header>
  );
}
