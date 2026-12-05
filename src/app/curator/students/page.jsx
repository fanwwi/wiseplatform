"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Search,
  Eye,
  AlertCircle,
  Clock3,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Lock,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { StatusBadge } from "../../admin/components/AdminUI";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { curatorsApi } from "../../../lib/services/curatorsApi";

const PAGE_LIMIT = 20;

export default function CuratorStudentsPage() {
  const { user } = useAuth();
  const { tr } = useLanguage();

  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [workload, setWorkload] = useState(null);
  const [page, setPage] = useState(1);

  const [roleFilter, setRoleFilter] = useState("ALL");
  const [cycleFilter, setCycleFilter] = useState("All");
  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  const loadAssigned = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchAssigned() {
      try {
        const [studentsRes, workloadRes] = await Promise.all([
          curatorsApi.getMyStudents({ page, limit: PAGE_LIMIT }),
          curatorsApi.getMyWorkload(),
        ]);
        if (!active) return;
        setRows(studentsRes.data || []);
        setMeta(studentsRes.meta);
        setWorkload(workloadRes || null);
        setError("");
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : tr("Failed to load assigned students.", "Не удалось загрузить назначенных студентов."),
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void fetchAssigned();
    return () => {
      active = false;
    };
  }, [page, reloadTick, tr]);

  const cycles = useMemo(
    () =>
      Array.from(
        new Set(rows.map((r) => r.student?.cycle).filter(Boolean)),
      ),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      const s = row.student;
      if (!s) return false;
      const matchesRole =
        roleFilter === "ALL" || row.assignmentRole === roleFilter;
      const matchesCycle =
        cycleFilter === "All" || s.cycle === cycleFilter;
      const matchesSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.country || "").toLowerCase().includes(q) ||
        (s.major || "").toLowerCase().includes(q);
      return matchesRole && matchesCycle && matchesSearch;
    });
  }, [rows, roleFilter, cycleFilter, search]);

  const primaryCount = rows.filter((r) => r.assignmentRole === "PRIMARY").length;
  const secondaryCount = rows.filter((r) => r.assignmentRole === "SECONDARY").length;

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("ASSIGNED ROSTER", "МОЯ ГРУППА СТУДЕНТОВ")}
          </div>
          <h1>{tr("My Students", "Мои студенты")}</h1>
          <p>
            {tr(
              `Viewing only students actively assigned to ${user?.fullName || "you"}. PRIMARY assignments grant edit access; SECONDARY assignments are strictly read-only.`,
              `Отображаются только студенты, активно назначенные ${user?.fullName || "вам"}. Роль PRIMARY даёт право редактирования, SECONDARY — только чтение.`,
            )}
          </p>
        </div>

        <button
          type="button"
          className={styles.secondaryButton}
          onClick={loadAssigned}
          disabled={loading}
        >
          <RefreshCw size={15} />
          {tr("Refresh", "Обновить")}
        </button>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Assigned", "Всего назначено")}</span>
            <strong>{meta.total}</strong>
            <small style={{ color: "#64748b", fontSize: 11.5 }}>
              {primaryCount} PRIMARY · {secondaryCount} SECONDARY
            </small>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Pending Reviews", "На проверке")}</span>
            <strong>{workload?.pendingReviewsCount ?? 0}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Overdue Assignments", "Просроченные задания")}</span>
            <strong>{workload?.overdueAssignmentsCount ?? 0}</strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {[
              { id: "ALL", label: tr("All Roles", "Все роли") },
              { id: "PRIMARY", label: "PRIMARY" },
              { id: "SECONDARY", label: tr("SECONDARY (Read-Only)", "SECONDARY (Чтение)") },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`${styles.filterPill} ${
                  roleFilter === tab.id ? styles.filterPillActive : ""
                }`}
                onClick={() => setRoleFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}

            {cycles.length > 0 && (
              <select
                aria-label={tr("Filter by admission cycle", "Фильтр по циклу")}
                className={styles.selectInput}
                value={cycleFilter}
                onChange={(e) => setCycleFilter(e.target.value)}
              >
                <option value="All">{tr("All Cycles", "Все циклы")}</option>
                {cycles.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder={tr("Search name, country, major...", "Поиск по имени, стране, специальности...")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {error ? (
          <div className={styles.emptyState}>
            <ShieldAlert size={30} />
            <h3>{tr("Could not load assigned students", "Ошибка загрузки студентов")}</h3>
            <p>{error}</p>
            <button type="button" className={styles.secondaryButton} onClick={loadAssigned}>
              {tr("Retry", "Повторить")}
            </button>
          </div>
        ) : loading ? (
          <div className={styles.emptyState}>
            <Users size={30} />
            <h3>{tr("Loading assigned students...", "Загрузка назначенных студентов...")}</h3>
          </div>
        ) : filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <Users size={30} />
            <h3>{tr("No assigned students found", "Назначенные студенты не найдены")}</h3>
            <p>
              {meta.total === 0
                ? tr("No students have been assigned to your roster yet.", "За вами пока не закреплено ни одного студента.")
                : tr("Adjust your search query or filters.", "Измените поисковый запрос или фильтры.")}
            </p>
          </div>
        ) : (
          <>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Student", "Студент")}</th>
                    <th>{tr("Assignment Role", "Роль куратора")}</th>
                    <th>{tr("Country", "Страна")}</th>
                    <th>{tr("Major & Cycle", "Специальность и цикл")}</th>
                    <th>{tr("Progress", "Прогресс")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Open", "Открыть")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => {
                    const stu = row.student;
                    const isSecondary = row.assignmentRole === "SECONDARY";
                    return (
                      <tr key={row.assignmentId}>
                        <td>
                          <div className={styles.personCell}>
                            <div className={styles.avatarSm}>{stu.initials}</div>
                            <div className={styles.personMeta}>
                              <Link
                                href={`/curator/students/${stu.id}`}
                                style={{
                                  color: "#172b4d",
                                  fontWeight: 650,
                                  textDecoration: "none",
                                }}
                              >
                                {stu.name}
                              </Link>
                              <span>{stu.email}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`${styles.badge} ${
                              isSecondary ? styles.badgePurple : styles.badgeBlue
                            }`}
                          >
                            {isSecondary && (
                              <Lock size={10} style={{ marginRight: 4 }} />
                            )}
                            {isSecondary
                              ? tr("SECONDARY · Read-Only", "SECONDARY · Чтение")
                              : "PRIMARY"}
                          </span>
                        </td>
                        <td>{stu.country || "—"}</td>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{stu.major || tr("Undecided", "Не указана")}</strong>
                            <span>{stu.cycle || "—"}</span>
                          </div>
                        </td>
                        <td>
                          <div className={styles.progressMiniWrap}>
                            <div className={styles.progressMiniTrack}>
                              <div
                                className={styles.progressMiniFill}
                                style={{ width: `${stu.progress}%` }}
                              />
                            </div>
                            <span className={styles.progressMiniLabel}>
                              {stu.progress}%
                            </span>
                          </div>
                        </td>
                        <td>
                          <StatusBadge value={stu.status} />
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <Link
                            href={`/curator/students/${stu.id}`}
                            className={styles.smallButton}
                          >
                            <Eye size={13} />
                            {isSecondary
                              ? tr("View Read-Only", "Только просмотр")
                              : tr("Open Profile", "Открыть профиль")}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {meta.totalPages > 1 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "14px 20px",
                  borderTop: "1px solid #eef2f7",
                  fontSize: 13,
                  color: "#64748b",
                }}
              >
                <span>
                  {tr(
                    `Page ${meta.page} of ${meta.totalPages} (${meta.total} total)`,
                    `Страница ${meta.page} из ${meta.totalPages} (всего: ${meta.total})`,
                  )}
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={meta.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} />
                    {tr("Previous", "Назад")}
                  </button>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={meta.page >= meta.totalPages}
                    onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  >
                    {tr("Next", "Далее")}
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
