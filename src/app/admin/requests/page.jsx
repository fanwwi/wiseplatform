"use client";

import { useState } from "react";
import { Send, Tag } from "lucide-react";

import styles from "../Admin.module.css";
import { useLanguage } from "../../../i18n/LanguageContext";
import StudentRequestsPanel from "../../../components/phase5/StudentRequestsPanel";
import RequestCategoriesManager from "../../../components/requests/RequestCategoriesManager";

export default function AdminRequestsPage() {
  const { tr } = useLanguage();
  const [activeTab, setActiveTab] = useState("requests");
  const [categoryReloadKey, setCategoryReloadKey] = useState(0);

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("STUDENT REQUESTS & CATEGORIES", "ЗАПРОСЫ СТУДЕНТОВ И КАТЕГОРИИ")}
          </div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Send size={24} />
            {tr("Student Requests", "Запросы студентов")}
          </h1>
          <p>
            {tr(
              "Filter and review all student requests by category, status, student, or date, and manage customizable request categories.",
              "Фильтруйте и проверяйте все запросы студентов по категории, статусу, студенту и дате, а также управляйте категориями запросов.",
            )}
          </p>
        </div>
      </section>

      <div className={styles.tabsBar} style={{ marginBottom: 18 }}>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "requests" ? styles.tabBtnActive : ""}`}
          onClick={() => setActiveTab("requests")}
        >
          <Send size={15} />
          {tr("All Requests", "Все запросы")}
        </button>
        <button
          type="button"
          className={`${styles.tabBtn} ${activeTab === "categories" ? styles.tabBtnActive : ""}`}
          onClick={() => setActiveTab("categories")}
        >
          <Tag size={15} />
          {tr("Request Categories", "Категории запросов")}
        </button>
      </div>

      {activeTab === "requests" ? (
        <StudentRequestsPanel key={categoryReloadKey} mode="admin" />
      ) : (
        <RequestCategoriesManager
          onCategoriesChanged={() => setCategoryReloadKey((k) => k + 1)}
        />
      )}
    </div>
  );
}
