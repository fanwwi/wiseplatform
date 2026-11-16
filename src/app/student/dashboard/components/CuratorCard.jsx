import Link from "next/link";
import { MessageCircle, ArrowUpRight } from "lucide-react";
import styles from "../Dashboard.module.css";

export default function CuratorCard() {
  return (
    <section className={styles.curatorCard}>
      <span className={styles.eyebrow}>YOUR SUPPORT</span>

      <h2>Your curator</h2>
      <p className={styles.curatorDescription}>
        Your personal guide throughout the admissions process.
      </p>

      <div className={styles.curatorInfo}>
        <div className={styles.curatorAvatar}>SJ</div>

        <div>
          <strong>Sarah Johnson</strong>
          <span>Admissions curator</span>
        </div>
      </div>

      <Link href="/student/messages" className={styles.curatorButton}>
        <MessageCircle size={17} />
        Message curator
        <ArrowUpRight size={16} />
      </Link>
    </section>
  );
}
