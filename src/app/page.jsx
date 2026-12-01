"use client";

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
