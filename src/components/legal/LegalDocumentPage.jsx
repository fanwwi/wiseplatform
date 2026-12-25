"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  FileText,
  MessageCircle,
  ShieldCheck,
} from "lucide-react";
import Header from "../layout/Header/Header";
import Footer from "../layout/Footer/Footer";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  LEGAL_CONTACT,
  LEGAL_DOCUMENTS,
  LEGAL_EFFECTIVE_DATE,
} from "./legalContent";
import styles from "./LegalDocumentPage.module.css";

/**
 * Branded WISE Legal Document page shared by /terms, /privacy, and /privacy-policy.
 * Matches the WISE landing visual identity and supports live EN / RU switching.
 */
export default function LegalDocumentPage({ docKey = "terms" }) {
  const { lang, tr } = useLanguage();
  const localeKey = lang === "ru" ? "ru" : "en";
  const doc = LEGAL_DOCUMENTS[docKey] || LEGAL_DOCUMENTS.terms;
  const isPrivacy = docKey === "privacy";

  const otherDocHref = isPrivacy ? "/terms" : "/privacy";
  const otherDocLabel = isPrivacy
    ? tr("Read Terms of Service", "Открыть Условия использования")
    : tr("Read Privacy Policy", "Открыть Политику конфиденциальности");

  return (
    <div className={styles.page}>
      <Header />

      <main>
        <section className={styles.hero}>
          <div className={styles.container}>
            <div className={styles.topRow}>
              <Link href="/" className={styles.backLink}>
                <ArrowLeft size={16} aria-hidden="true" />
                <span>{tr("Back to WISE Home", "На главную WISE")}</span>
              </Link>

              <nav
                className={styles.docSwitcher}
                aria-label={tr("Legal documents", "Правовые документы")}
              >
                <Link
                  href="/terms"
                  className={`${styles.docTab} ${!isPrivacy ? styles.docTabActive : ""}`}
                  aria-current={!isPrivacy ? "page" : undefined}
                >
                  <FileText size={14} aria-hidden="true" />
                  <span>{tr("Terms of Service", "Условия")}</span>
                </Link>
                <Link
                  href="/privacy"
                  className={`${styles.docTab} ${isPrivacy ? styles.docTabActive : ""}`}
                  aria-current={isPrivacy ? "page" : undefined}
                >
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>{tr("Privacy Policy", "Конфиденциальность")}</span>
                </Link>
              </nav>
            </div>

            <div className={styles.eyebrow}>
              <span className={styles.eyebrowDot} aria-hidden="true" />
              <span>{doc.eyebrow[localeKey]}</span>
            </div>

            <h1>
              {doc.titleStart[localeKey]}{" "}
              <span>{doc.titleAccent[localeKey]}</span>
            </h1>

            <p className={styles.lead}>{doc.lead[localeKey]}</p>

            <div className={styles.metaRow}>
              <span className={styles.metaPill}>
                <Calendar size={14} aria-hidden="true" />
                <span>{tr("Last updated:", "Обновлено:")}</span>
                <strong>{LEGAL_EFFECTIVE_DATE[localeKey]}</strong>
              </span>
              <span className={styles.metaPill}>
                <ShieldCheck size={14} aria-hidden="true" />
                <span>{tr("Applies to:", "Применяется к:")}</span>
                <strong>
                  {tr(
                    "Students, Curators, Mentors & Admins",
                    "Студентам, кураторам, менторам и администраторам",
                  )}
                </strong>
              </span>
            </div>

            <div className={styles.highlightsGrid}>
              {doc.highlights[localeKey].map((text, idx) => (
                <div key={idx} className={styles.highlightCard}>
                  <span className={styles.highlightIcon} aria-hidden="true">
                    <CheckCircle2 size={16} />
                  </span>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.contentSection}>
          <div className={styles.container}>
            <div className={styles.layoutGrid}>
              <aside className={styles.sidebar}>
                <div className={styles.tocCard}>
                  <h2 className={styles.tocTitle}>
                    {tr("On this page", "Содержание")}
                  </h2>
                  <ul className={styles.tocList}>
                    {doc.sections.map((section) => (
                      <li key={section.id}>
                        <a href={`#${section.id}`} className={styles.tocLink}>
                          {section.title[localeKey]}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className={styles.sideCard}>
                  <h3>{tr("Questions about WISE?", "Есть вопросы к WISE?")}</h3>
                  <p>
                    {tr(
                      "Reach our admissions & compliance team directly if you need clarification or want to manage your data.",
                      "Свяжитесь с нашей командой напрямую, если нужны разъяснения или помощь с управлением данными.",
                    )}
                  </p>
                  <a
                    href={LEGAL_CONTACT.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.sideButton}
                  >
                    <MessageCircle size={15} aria-hidden="true" />
                    <span>{tr("Contact via WhatsApp", "Написать в WhatsApp")}</span>
                  </a>
                  <Link href={otherDocHref} className={styles.sideSecondaryLink}>
                    <span>{otherDocLabel}</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </aside>

              <article className={styles.article}>
                {doc.sections.map((section) => (
                  <section
                    key={section.id}
                    id={section.id}
                    className={styles.sectionCard}
                  >
                    <h2>{section.title[localeKey]}</h2>

                    {section.callout && (
                      <div className={styles.callout}>
                        <ShieldCheck size={18} aria-hidden="true" />
                        <span>{section.callout[localeKey]}</span>
                      </div>
                    )}

                    {section.paragraphs?.[localeKey]?.map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}

                    {section.bullets?.[localeKey]?.length > 0 && (
                      <ul className={styles.bulletList}>
                        {section.bullets[localeKey].map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}

                <div className={styles.bottomCta}>
                  <div>
                    <h3>
                      {tr(
                        "Ready to continue your admissions journey?",
                        "Готовы продолжить путь к поступлению?",
                      )}
                    </h3>
                    <p>
                      {tr(
                        "Sign in to your WISE workspace or review our companion legal document.",
                        "Войдите в свой личный кабинет WISE или ознакомьтесь со смежным документом.",
                      )}
                    </p>
                  </div>
                  <div className={styles.bottomCtaActions}>
                    <Link href="/login" className={styles.ctaLightBtn}>
                      <span>{tr("Go to Login", "Войти в WISE")}</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </Link>
                    <Link href={otherDocHref} className={styles.ctaGhostBtn}>
                      <span>{otherDocLabel}</span>
                    </Link>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
