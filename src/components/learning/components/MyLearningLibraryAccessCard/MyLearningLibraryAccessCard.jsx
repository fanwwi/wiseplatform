"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BookOpen, Calendar, Lock } from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { learningApi } from "../../../../lib/services/learningApi";
import { formatGrantDate } from "../StaffMemberLearningAccessEditor/StaffMemberLearningAccessEditor";
import styles from "./MyLearningLibraryAccessCard.module.css";

/**
 * Staff Dashboard Widget — "My Learning Library Access".
 * Displays ONLY the learning modules explicitly authorized for the current Curator or Mentor.
 */
export default function MyLearningLibraryAccessCard({
  role = "CURATOR",
  reloadTick = 0,
}) {
  const { tr, language } = useLanguage();
  const locale = language === "RU" ? "ru" : "en";
  const [modules, setModules] = useState([]);
  const [loadedTick, setLoadedTick] = useState(-1);
  const [error, setError] = useState("");
  const loading = loadedTick !== reloadTick;

  const basePath = role === "MENTOR" ? "/mentor/lessons" : "/curator/lessons";

  useEffect(() => {
    let active = true;
    learningApi
      .getMyStaffAccess()
      .then((res) => {
        if (!active) return;
        setModules(Array.isArray(res?.modules) ? res.modules : []);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err?.message ||
            tr(
              "Failed to load your Learning Library access.",
              "Не удалось загрузить ваш доступ к библиотеке обучения.",
            ),
        );
      })
      .finally(() => {
        if (active) setLoadedTick(reloadTick);
      });
    return () => {
      active = false;
    };
  }, [reloadTick, tr]);

  const scopeLabel = (scope) => {
    if (scope === "MODULE") return tr("Full Module", "Весь модуль");
    if (scope === "STAGE") return tr("Selected Stages", "Выбранные разделы");
    if (scope === "LESSON") return tr("Selected Lessons", "Выбранные уроки");
    return tr("Full Access", "Полный доступ");
  };

  return (
    <section className={adminStyles.panel}>
      <div className={adminStyles.panelHeader}>
        <div>
          <h2>{tr("My Learning Library Access", "Мой доступ к библиотеке обучения")}</h2>
          <p>
            {tr(
              "Modules currently authorized for your account. Contact an Admin to request additional modules.",
              "Модули, открытые для вашего аккаунта. Для получения доступа к другим модулям обратитесь к администратору.",
            )}
          </p>
        </div>
        <Link href={basePath} className={adminStyles.smallButton}>
          {tr("Open Library", "Открыть библиотеку")}
        </Link>
      </div>

      {loading ? (
        <div className={adminStyles.emptyState}>
          <p>{tr("Loading authorized modules...", "Загрузка доступных модулей...")}</p>
        </div>
      ) : error ? (
        <div className={adminStyles.emptyState}>
          <p>{error}</p>
        </div>
      ) : modules.length === 0 ? (
        <div className={adminStyles.emptyState}>
          <Lock size={22} />
          <p>
            {tr(
              "No learning modules are currently assigned to your account.",
              "Для вашего аккаунта пока не открыт ни один учебный модуль.",
            )}
          </p>
        </div>
      ) : (
        <div className={styles.list}>
          {modules.map((mod) => {
            const query = new URLSearchParams({ moduleId: mod.id });
            if (mod.firstLessonId) query.set("lessonId", mod.firstLessonId);
            const href = `${basePath}?${query.toString()}`;
            return (
              <Link key={mod.id} href={href} className={styles.moduleCard}>
                <div className={styles.moduleMain}>
                  <span className={styles.moduleTitle}>
                    <BookOpen size={15} />
                    {mod.title}
                  </span>
                  {mod.description && (
                    <p className={styles.moduleDesc}>{mod.description}</p>
                  )}
                  <div className={styles.moduleMeta}>
                    <span className={styles.scopeBadge}>{scopeLabel(mod.accessScope)}</span>
                    <span>
                      {mod.stageCount} {tr("stage(s)", "раздел(ов)")} · {mod.lessonCount}{" "}
                      {tr("lesson(s)", "урок(ов)")}
                    </span>
                    {mod.grantedAt && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                        <Calendar size={11} />
                        {formatGrantDate(mod.grantedAt, locale)}
                      </span>
                    )}
                  </div>
                </div>
                <ArrowUpRight size={16} />
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
