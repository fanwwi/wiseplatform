"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Layers,
  RefreshCw,
  RotateCcw,
  Search,
  Target,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { ConfirmDialog } from "../../app/admin/components/AdminUI";
import { useLanguage } from "../../i18n/LanguageContext";
import { archiveApi } from "../../lib/services/archiveApi";

export default function ArchiveCenterWorkspace({ role = "ADMIN" }) {
  const { tr } = useLanguage();
  const isAdmin = role === "ADMIN";

  const categories = useMemo(
    () => [
      { id: "students", label: tr("Students", "Студенты"), icon: Users },
      ...(isAdmin
        ? [
            { id: "curators", label: tr("Curators", "Кураторы"), icon: UserCheck },
            { id: "mentors", label: tr("Mentors", "Менторы"), icon: UserCog },
          ]
        : []),
      { id: "assignments", label: tr("Assignments", "Задания"), icon: ClipboardList },
      { id: "deadlines", label: tr("Deadlines", "Дедлайны"), icon: CalendarClock },
      { id: "goals", label: tr("Goals", "Цели"), icon: Target },
      { id: "resources", label: tr("Resources", "Материалы"), icon: BookOpen },
      { id: "learningModules", label: tr("Modules", "Модули"), icon: Archive },
      { id: "groups", label: tr("Groups", "Группы"), icon: Layers },
    ],
    [isAdmin, tr],
  );

  const [activeCategory, setActiveCategory] = useState("students");
  const [data, setData] = useState({
    students: [],
    curators: [],
    mentors: [],
    assignments: [],
    deadlines: [],
    goals: [],
    resources: [],
    learningModules: [],
    groups: [],
  });
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  const load = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    archiveApi
      .list()
      .then((res) => {
        if (!active) return;
        setData({
          students: res?.students || [],
          curators: res?.curators || [],
          mentors: res?.mentors || [],
          assignments: res?.assignments || [],
          deadlines: res?.deadlines || [],
          goals: res?.goals || [],
          resources: res?.resources || [],
          learningModules: res?.learningModules || [],
          groups: res?.groups || [],
        });
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load archive.", "Не удалось загрузить архив."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick, tr]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(t);
  }, [notice]);

  const totalArchived = useMemo(
    () =>
      categories.reduce((sum, cat) => sum + (data[cat.id]?.length || 0), 0),
    [categories, data],
  );

  const items = useMemo(() => {
    const list = data[activeCategory] || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        (item.title || "").toLowerCase().includes(q) ||
        (item.subtitle || "").toLowerCase().includes(q) ||
        (item.meta || "").toLowerCase().includes(q),
    );
  }, [data, activeCategory, search]);

  const handleRestore = async (item) => {
    setBusyId(item.id);
    setError("");
    try {
      await archiveApi.restore(activeCategory, item.id);
      setNotice({
        type: "success",
        text: tr(
          `Restored "${item.title}" successfully.`,
          `«${item.title}» успешно восстановлен(а).`,
        ),
      });
      load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not restore item.", "Не удалось восстановить объект."),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setError("");
    try {
      await archiveApi.deletePermanent(activeCategory, deleteTarget.id);
      setNotice({
        type: "success",
        text: tr(
          `Permanently deleted "${deleteTarget.title}".`,
          `«${deleteTarget.title}» удалён(а) навсегда.`,
        ),
      });
      setDeleteTarget(null);
      load();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not permanently delete item.", "Не удалось удалить объект."),
      );
      setDeleteTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  const canDeleteCategory = isAdmin || activeCategory !== "groups";

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("ARCHIVE CENTER", "ЦЕНТР АРХИВА")}
          </div>
          <h1>{tr("Archived Objects", "Архив")}</h1>
          <p>
            {tr(
              "Inspect archived items by category. Restore them anytime or delete permanently.",
              "Просматривайте архивированные объекты по категориям. Восстанавливайте в любой момент или удаляйте навсегда.",
            )}
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={load}
            disabled={loading}
          >
            <RefreshCw size={14} /> {tr("Refresh", "Обновить")}
          </button>
        </div>
      </section>

      {notice && (
        <div
          role="status"
          style={{
            marginBottom: 14,
            padding: "11px 16px",
            borderRadius: 12,
            background: "var(--wise-success-bg)",
            border: "1px solid var(--wise-success-border)",
            color: "var(--wise-success-text)",
            fontSize: 13.5,
            fontWeight: 600,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <CheckCircle2 size={16} /> {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            style={{ background: "none", border: 0, cursor: "pointer", color: "inherit" }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <div
          style={{
            marginBottom: 14,
            padding: "11px 16px",
            borderRadius: 12,
            background: "var(--wise-danger-bg)",
            border: "1px solid var(--wise-danger-border)",
            color: "var(--wise-danger-text)",
            fontSize: 13.5,
          }}
        >
          {error}
        </div>
      )}

      <section className={styles.statsGrid3} style={{ marginBottom: 18 }}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.neutral}`}>
            <Archive size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Archived", "Всего в архиве")}</span>
            <strong>{totalArchived}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Archived Students", "Студентов в архиве")}</span>
            <strong>{data.students.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <ClipboardList size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Archived Tasks & Deadlines", "Заданий и дедлайнов")}</span>
            <strong>{data.assignments.length + data.deadlines.length}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar} style={{ flexWrap: "wrap", gap: 10 }}>
          <div className={styles.filterGroup} style={{ flexWrap: "wrap" }}>
            {categories.map((cat) => {
              const Icon = cat.icon;
              const count = data[cat.id]?.length || 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`${styles.filterPill} ${
                    activeCategory === cat.id ? styles.filterPillActive : ""
                  }`}
                  onClick={() => setActiveCategory(cat.id)}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <Icon size={13} />
                  {cat.label}
                  <span className={styles.filterCount}>{count}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={14} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("Search archived items...", "Поиск в архиве...")}
            />
          </div>
        </div>

        {loading ? (
          <div className={styles.emptyState}>
            <Archive size={28} />
            <h3>{tr("Loading archive...", "Загрузка архива...")}</h3>
          </div>
        ) : items.length === 0 ? (
          <div className={styles.emptyState}>
            <Archive size={30} />
            <h3>{tr("No archived items in this category", "В этой категории архив пуст")}</h3>
            <p>
              {tr(
                "Archived objects appear here so you can safely restore or permanently delete them.",
                "Архивированные объекты появятся здесь — их можно безопасно восстановить или удалить навсегда.",
              )}
            </p>
          </div>
        ) : (
          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            {items.map((item) => (
              <div
                key={item.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  padding: "13px 16px",
                  borderRadius: 14,
                  border: "1px solid var(--wise-border)",
                  background: "var(--wise-surface)",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 14.5, color: "var(--wise-navy)" }}>
                      {item.title}
                    </strong>
                    {item.meta && (
                      <span className={`${styles.badge} ${styles.badgeMuted}`}>
                        {item.meta}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--wise-muted)", marginTop: 3 }}>
                    {[
                      item.subtitle,
                      item.archivedAt
                        ? `${tr("Archived", "В архиве с")}: ${new Date(item.archivedAt).toLocaleString()}`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    disabled={busyId === item.id}
                    onClick={() => handleRestore(item)}
                  >
                    <RotateCcw size={14} />
                    {tr("Restore", "Восстановить")}
                  </button>
                  {canDeleteCategory && (
                    <button
                      type="button"
                      className={styles.dangerButton}
                      disabled={busyId === item.id}
                      onClick={() => setDeleteTarget(item)}
                    >
                      <Trash2 size={14} />
                      {tr("Delete", "Удалить")}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {deleteTarget && (
        <ConfirmDialog
          title={tr("Delete Permanently?", "Удалить навсегда?")}
          message={tr(
            `Permanently deleting "${deleteTarget.title}" cannot be undone.`,
            `Удаление «${deleteTarget.title}» навсегда нельзя отменить.`,
          )}
          confirmLabel={tr("Delete Permanently", "Удалить навсегда")}
          danger
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
}
