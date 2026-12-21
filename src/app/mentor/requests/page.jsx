"use client";

import styles from "../../admin/Admin.module.css";
import StudentRequestsPanel from "../../../components/requests/StudentRequestsPanel";
import { useLanguage } from "../../../i18n/LanguageContext";

export default function MentorRequestsPage() {
  const { tr } = useLanguage();
  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("MENTOR WORKSPACE", "КАБИНЕТ МЕНТОРА")}
          </div>
          <h1>{tr("Requests", "Запросы")}</h1>
          <p>
            {tr(
              "Review, approve, or request revisions on submissions from your assigned students.",
              "Проверяйте, одобряйте или отправляйте на доработку запросы ваших студентов.",
            )}
          </p>
        </div>
      </section>
      <StudentRequestsPanel mode="mentor" />
    </div>
  );
}
