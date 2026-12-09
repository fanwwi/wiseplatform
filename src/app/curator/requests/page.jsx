"use client";

import { Send } from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { useLanguage } from "../../../i18n/LanguageContext";
import StudentRequestsPanel from "../../../components/phase5/StudentRequestsPanel";

export default function CuratorRequestsPage() {
  const { tr } = useLanguage();

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("INCOMING STUDENT REQUESTS", "ВХОДЯЩИЕ ЗАПРОСЫ СТУДЕНТОВ")}
          </div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Send size={24} />
            {tr("Student Requests", "Запросы студентов")}
          </h1>
          <p>
            {tr(
              "Review essays, documents, and questions submitted by your students with target deadlines.",
              "Проверяйте эссе, документы и запросы ваших студентов, оставляйте фидбек и утверждайте работы.",
            )}
          </p>
        </div>
      </section>

      <StudentRequestsPanel mode="primary-curator" />
    </div>
  );
}
