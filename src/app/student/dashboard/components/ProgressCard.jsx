"use client";

import Link from "next/link";
import { ArrowRight, Target } from "lucide-react";
import { useLanguage } from "../../../../i18n/LanguageContext";
import styles from "../Dashboard.module.css";

const progress = 62;

export default function ProgressCard() {
  const { tr } = useLanguage();

  return (
    <section className={styles.progressCard}>
      <div className={styles.cardTop}>
        <div>
          <span className={styles.eyebrow}>{tr("YOUR JOURNEY", "ВАШ ПРОГРЕСС")}</span>
          <h2 className={styles.cardTitle}>{tr("Overall progress", "Общий прогресс")}</h2>
        </div>

        <div className={styles.iconBoxBlue}>
          <Target size={21} />
        </div>
      </div>

      <div className={styles.progressValue}>
        <strong>{progress}%</strong>
        <span>{tr("3 of 5 goals completed", "3 из 5 целей выполнено")}</span>
      </div>

      <div
        className={styles.progressTrack}
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Overall admissions progress"
      >
        <div
          className={styles.progressFill}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className={styles.progressFooter}>
        <span>{tr("You are making great progress!", "Вы делаете отличные успехи!")}</span>

        <Link href="/student/profile?tab=goals">
          {tr("View goals", "К целям")} <ArrowRight size={15} />
        </Link>
      </div>
    </section>
  );
}
