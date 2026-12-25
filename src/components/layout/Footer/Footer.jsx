"use client";

import Link from "next/link";
import styles from "./Footer.module.css";
import { useLanguage } from "../../../i18n/LanguageContext";

const phone = "13154030957";

const message = encodeURIComponent(
  "Hello! I'm interested in WISE and would like to learn more about your services.",
);

const whatsappLink = `https://wa.me/${phone}?text=${message}`;

function ArrowIcon() {
  return (
    <svg
      width="17"
      height="17"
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

export default function Footer() {
  const { t } = useLanguage();

  return (
    <footer className={styles.footer}>
      <div className={styles.container}>
        <div className={styles.main}>
          <div className={styles.brand}>
            <Link href="/" className={styles.logo}>
              <img src="/assets/logo2.png" alt="WISE" />
            </Link>

            <p>{t("home.footerTagline")}</p>
          </div>

          <div className={styles.column}>
            <h3>{t("home.footerExplore")}</h3>
            <Link href="/#about">{t("home.footerAboutUs")}</Link>
          </div>

          <div className={styles.column}>
            <h3>{t("home.footerResources")}</h3>
            <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
              {t("home.footerContact")}
            </a>
            <Link href="/terms">{t("home.footerTerms")}</Link>
            <Link href="/privacy">{t("home.footerPrivacy")}</Link>
          </div>

          <div className={styles.column}>
            <h3>{t("home.footerGetStarted")}</h3>
            <p>{t("home.footerReady")}</p>

            <Link href="/login" className={styles.footerLink}>
              {t("home.footerLogin")}
              <ArrowIcon />
            </Link>
          </div>
        </div>

        <div className={styles.bottom}>
          <span>{t("common.allRightsReserved")}</span>
          <span>{t("home.footerBuilt")}</span>
        </div>
      </div>
    </footer>
  );
}
