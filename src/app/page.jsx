"use client";

import { useState } from "react";
import Link from "next/link";
import Header from "@/components/layout/Header/Header";
import Footer from "@/components/layout/Footer/Footer";
import styles from "./page.module.css";
import { useLanguage } from "../i18n/LanguageContext";

function ArrowIcon({ diagonal = false }) {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      {diagonal ? (
        <path
          d="M7 17L17 7M7 7h10v10"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M5 12h14M12 5l7 7-7 7"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

function DashboardPreview({ t }) {
  return (
    <div className={styles.visual}>
      <div className={styles.visualGlow} />

      <div className={styles.visualCircle}>
        <span>W</span>
      </div>

      <div className={styles.floatingBadge}>
        <div className={styles.badgeIcon}>✓</div>
        <div>
          <strong>{t("home.previewBadgeTitle")}</strong>
          <span>{t("home.previewBadgeSub")}</span>
        </div>
      </div>

      <div className={styles.dashboard}>
        <div className={styles.dashboardTop}>
          <div className={styles.dashLogo}>
            <span>W</span>
            WISE
          </div>

          <div className={styles.dashTopRight}>
            <div className={styles.notification}>3</div>
            <div className={styles.avatar}>F</div>
          </div>
        </div>

        <div className={styles.dashboardBody}>
          <span className={styles.dashEyebrow}>{t("home.previewEyebrow")}</span>

          <h3>{t("home.previewGreeting")}</h3>
          <p>{t("home.previewSub")}</p>

          <div className={styles.progressCard}>
            <div className={styles.progressHeader}>
              <div>
                <span>{t("home.previewJourney")}</span>
                <strong>{t("home.previewCompleted")}</strong>
              </div>
              <span className={styles.progressPercent}>68%</span>
            </div>

            <div className={styles.progressTrack}>
              <div className={styles.progressFill} />
            </div>

            <div className={styles.progressBottom}>
              <span>{t("home.previewKeepUp")}</span>
              <span>68 / 100</span>
            </div>
          </div>

          <div className={styles.dashSectionHeader}>
            <strong>{t("home.previewNextSteps")}</strong>
            <span>
              {t("common.viewAll")} <ArrowIcon />
            </span>
          </div>

          <div className={styles.task}>
            <div className={styles.taskIcon}>✎</div>
            <div className={styles.taskInfo}>
              <strong>{t("home.previewTask1")}</strong>
              <span>{t("home.previewTask1Sub")}</span>
            </div>
            <span className={styles.taskStatus}>
              {t("common.inProgress", "In progress")}
            </span>
          </div>

          <div className={styles.task}>
            <div className={styles.taskIcon}>◎</div>
            <div className={styles.taskInfo}>
              <strong>{t("home.previewTask2")}</strong>
              <span>{t("home.previewTask2Sub")}</span>
            </div>
            <span className={styles.taskDone}>✓</span>
          </div>

          <div className={styles.task}>
            <div className={styles.taskIcon}>▤</div>
            <div className={styles.taskInfo}>
              <strong>{t("home.previewTask3")}</strong>
              <span>{t("home.previewTask3Sub")}</span>
            </div>
            <span className={styles.taskStatusUpcoming}>
              {t("home.previewUpcoming")}
            </span>
          </div>
        </div>
      </div>

      <div className={styles.floatingCard}>
        <div className={styles.floatingCardIcon}>🕮</div>
        <div>
          <strong>{t("home.previewMilestone")}</strong>
          <span>{t("home.previewMilestoneSub")}</span>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const { t, translateStatus } = useLanguage();

  const features = [
    {
      number: "01",
      title: t("home.feat1Title"),
      description: t("home.feat1Desc"),
      icon: "◎",
    },
    {
      number: "02",
      title: t("home.feat2Title"),
      description: t("home.feat2Desc"),
      icon: "▤",
    },
    {
      number: "03",
      title: t("home.feat3Title"),
      description: t("home.feat3Desc"),
      icon: "↗",
    },
  ];

  const steps = [
    {
      number: "01",
      title: t("home.step1Title"),
      description: t("home.step1Desc"),
    },
    {
      number: "02",
      title: t("home.step2Title"),
      description: t("home.step2Desc"),
    },
    {
      number: "03",
      title: t("home.step3Title"),
      description: t("home.step3Desc"),
    },
    {
      number: "04",
      title: t("home.step4Title"),
      description: t("home.step4Desc"),
    },
  ];

  return (
    <main className={styles.page}>
      <Header />

      {/* HERO */}
      <section className={styles.hero}>
        <div className={styles.heroContainer}>
          <div className={styles.heroContent}>
            <div className={styles.eyebrow}>
              <span className={styles.eyebrowDot} />
              {t("home.eyebrow")}
            </div>

            <h1>
              {t("home.heroTitle1")}
              <br />
              <span>{t("home.heroTitleHighlight")}</span>
              <br />
              {t("home.heroTitle2")}
            </h1>

            <p className={styles.heroDescription}>{t("home.heroDesc")}</p>

            <div className={styles.heroActions}>
              <Link href="/login" className={styles.primaryButton}>
                {t("home.startJourney")}
                <ArrowIcon />
              </Link>
            </div>

            <div className={styles.heroNote}>
              <div className={styles.noteAvatars}>
                <span>W</span>
                <span>✦</span>
                <span>+</span>
              </div>

              <p>
                {t("home.notePrefix")}
                <strong>{t("home.noteBold")}</strong>
              </p>
            </div>
          </div>

          <DashboardPreview
            t={(k) =>
              k === "common.inProgress"
                ? translateStatus("In progress")
                : t(k)
            }
          />
        </div>

        <div className={styles.heroBottom}>
          <span>{t("home.builtAround")}</span>
          <span className={styles.scrollLine} />
          <span>01 / 04</span>
        </div>
      </section>

      {/* STATS */}
      <section className={styles.stats}>
        <div className={styles.statsInner}>
          <div className={styles.statsIntro}>
            <span>{t("home.statsEyebrow")}</span>
            <p>{t("home.statsDesc")}</p>
          </div>

          <div className={styles.statItem}>
            <strong>
              1,000<span>+</span>
            </strong>
            <span>{t("home.statStudents")}</span>
          </div>

          <div className={styles.statItem}>
            <strong>
              7<span>+</span>
            </strong>
            <span>{t("home.statCountries")}</span>
          </div>

          <div className={styles.statItem}>
            <strong>
              10<span>+</span>
            </strong>
            <span>{t("home.statDirections")}</span>
          </div>

          <div className={styles.statItem}>
            <strong>
              3<span>+</span>
            </strong>
            <span>{t("home.statYears")}</span>
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section className={styles.features} id="about">
        <div className={styles.sectionContainer}>
          <div className={styles.sectionHeading}>
            <div>
              <span className={styles.sectionEyebrow}>
                {t("home.whyEyebrow")}
              </span>

              <h2>
                {t("home.whyTitle1")}
                <br />
                <span>{t("home.whyTitle2")}</span>
              </h2>
            </div>

            <p>{t("home.whyDesc")}</p>
          </div>

          <div className={styles.featureGrid}>
            {features.map((feature) => (
              <article className={styles.featureCard} key={feature.number}>
                <div className={styles.featureTop}>
                  <span className={styles.featureNumber}>{feature.number}</span>
                  <span className={styles.featureIcon}>{feature.icon}</span>
                </div>

                <h3>{feature.title}</h3>
                <p>{feature.description}</p>

                <Link href="/login" className={styles.featureLink}>
                  {t("home.discoverMore")} <ArrowIcon />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className={styles.process}>
        <div className={styles.sectionContainer}>
          <div className={styles.processHeading}>
            <span className={styles.sectionEyebrow}>
              {t("home.processEyebrow")}
            </span>

            <h2>
              {t("home.processTitle1")}
              <br />
              <span>{t("home.processTitle2")}</span>
            </h2>

            <p>{t("home.processDesc")}</p>
          </div>

          <div className={styles.steps}>
            {steps.map((step) => (
              <article className={styles.step} key={step.number}>
                <div className={styles.stepNumber}>{step.number}</div>
                <div className={styles.stepLine} />
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* PUBLIC FAQ */}
      <PublicFaqSection />

      {/* CTA */}
      <section className={styles.cta}>
        <div className={styles.ctaInner}>
          <div className={styles.ctaDecor} />

          <span className={styles.ctaEyebrow}>{t("home.ctaEyebrow")}</span>

          <h2>
            {t("home.ctaTitle1")}
            <br />
            {t("home.ctaTitle2")}
          </h2>

          <p>{t("home.ctaDesc")}</p>

          <Link href="/login" className={styles.ctaButton}>
            {t("home.ctaBtn")}
            <ArrowIcon />
          </Link>
        </div>
      </section>

      <Footer />
    </main>
  );
}

const PUBLIC_FAQS = [
  {
    qEn: "Who is the WISE Admissions Platform built for?",
    qRu: "Для кого создана платформа WISE?",
    aEn: "WISE connects admissions administrators, dedicated curators (advisors), and international university applicants in a single structured workspace.",
    aRu: "WISE объединяет администраторов, кураторов и поступающих в зарубежные университеты в единой структурированной системе.",
  },
  {
    qEn: "How do students get access to their account?",
    qRu: "Как студенты получают доступ к личному кабинету?",
    aEn: "Student accounts are onboarded by an administrator or Primary Curator with generated login credentials provided directly to the student.",
    aRu: "Аккаунты студентов создаются администратором или основным куратором с выдачей готовых данных для входа напрямую студенту.",
  },
  {
    qEn: "What can curators manage inside WISE?",
    qRu: "Чем управляют кураторы внутри WISE?",
    aEn: "Primary Curators manage student 360° profiles, weighted admission goals, assignment distribution, submission reviews, deadlines, and curated study resources.",
    aRu: "Основные кураторы ведут 360° профили студентов, цели поступления, выдачу и проверку заданий, дедлайны и учебные материалы.",
  },
  {
    qEn: "Is student data private and role-protected?",
    qRu: "Защищены ли данные студентов?",
    aEn: "Yes. Every API endpoint enforces strict server-side RBAC: students see only their own academic data, while internal notes and escalations are strictly staff-only.",
    aRu: "Да. Каждый эндпоинт API проверяет роли и права доступа на сервере: студенты видят только свои данные, а внутренние заметки и инциденты доступны только персоналу.",
  },
];

function PublicFaqSection() {
  const { tr, lang } = useLanguage();
  const [openIdx, setOpenIdx] = useState(0);

  return (
    <section
      id="faq"
      style={{
        padding: "72px 24px",
        maxWidth: 920,
        margin: "0 auto",
      }}
    >
      <div style={{ textAlign: "center", marginBottom: 32 }}>
        <span className={styles.sectionEyebrow}>
          {tr("FREQUENTLY ASKED QUESTIONS", "ЧАСТЫЕ ВОПРОСЫ")}
        </span>
        <h2 style={{ fontSize: 32, margin: "10px 0 8px", color: "var(--wise-navy)" }}>
          {tr("Everything you need to know", "Ответы на главные вопросы")}
        </h2>
        <p style={{ color: "var(--wise-muted)", fontSize: 15, margin: 0 }}>
          {tr(
            "Clear workflows for students, curators, and admissions teams.",
            "Понятный процесс для студентов, кураторов и приёмных команд.",
          )}
        </p>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {PUBLIC_FAQS.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div
              key={item.qEn}
              style={{
                border: "1px solid var(--wise-border)",
                borderRadius: 14,
                background: "var(--wise-surface)",
                overflow: "hidden",
              }}
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                style={{
                  width: "100%",
                  padding: "18px 20px",
                  border: 0,
                  background: isOpen ? "var(--wise-surface-alt)" : "var(--wise-surface)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  textAlign: "left",
                  fontWeight: 650,
                  fontSize: 15.5,
                  color: "var(--wise-navy)",
                  cursor: "pointer",
                }}
              >
                <span>{lang === "ru" ? item.qRu : item.qEn}</span>
                <span style={{ fontSize: 18, color: "var(--wise-accent-text)", marginLeft: 12 }}>
                  {isOpen ? "−" : "+"}
                </span>
              </button>
              {isOpen && (
                <div
                  style={{
                    padding: "0 20px 18px",
                    fontSize: 14.5,
                    color: "var(--wise-text-secondary)",
                    lineHeight: 1.65,
                  }}
                >
                  {lang === "ru" ? item.aRu : item.aEn}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
