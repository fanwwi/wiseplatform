import Link from "next/link";
import { ArrowRight, Target } from "lucide-react";
import styles from "../Dashboard.module.css";

const progress = 62;

export default function ProgressCard() {
  return (
    <section className={styles.progressCard}>
      <div className={styles.cardTop}>
        <div>
          <span className={styles.eyebrow}>YOUR JOURNEY</span>
          <h2 className={styles.cardTitle}>Overall progress</h2>
        </div>

        <div className={styles.iconBoxBlue}>
          <Target size={21} />
        </div>
      </div>

      <div className={styles.progressValue}>
        <strong>{progress}%</strong>
        <span>3 of 5 goals completed</span>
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
        <span>You're making great progress!</span>

        <Link href="/student/profile?tab=goals">
          View goals <ArrowRight size={15} />
        </Link>
      </div>
    </section>
  );
}
