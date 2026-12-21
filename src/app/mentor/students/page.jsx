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
  Layers,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { StatusBadge } from "../../admin/components/AdminUI";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { mentorsApi } from "../../../lib/services/mentorsApi";
import { settingsApi } from "../../../lib/services/settingsApi";
import StudentGroupsManager from "../../../components/phase5/StudentGroupsManager";
import GroupColorBadge from "../../../components/common/GroupColorBadge";
import { StudentColorTagBadge } from "../../../components/common/StudentColorTagPicker";
import PresenceBadge from "../../../components/common/PresenceBadge";
import { RoadmapStatusBadge } from "../../../components/common/RoadmapBadge";
import WiseSelect from "../../../components/common/WiseSelect";
import { GROUP_COLOR_OPTIONS } from "../../../lib/groupColors";

const PAGE_LIMIT = 20;

export default function MentorStudentsPage() {
  const { user } = useAuth();
  const { tr, lang } = useLanguage();
  const isRu = lang === "ru";

  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [workload, setWorkload] = useState(null);
  const [page, setPage] = useState(1);

  const [cycleFilter, setCycleFilter] = useState("All");
  const [subgroupFilter, setSubgroupFilter] = useState("ALL");
  const [colorFilter, setColorFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);
  const [groups, setGroups] = useState([]);
  const [showGroupsModal, setShowGroupsModal] = useState(false);

  const loadAssigned = useCallback(() => {
    setLoading(true);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    settingsApi
      .getReference()
      .then((ref) => {
        if (!active) return;
        setGroups(ref?.groups || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [reloadTick]);

  useEffect(() => {
    let active = true;
    async function fetchAssigned() {
      try {
        const [studentsRes, workloadRes] = await Promise.all([
          mentorsApi.getMyStudents({ page, limit: PAGE_LIMIT }),
          mentorsApi.getMyWorkload(),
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

  const cycleNames = useMemo(
    () => Array.from(new Set(rows.map((r) => r.student?.cycle).filter(Boolean))),
    [rows],
  );
  const subgroups = useMemo(
    () => groups.filter((g) => Boolean(g.parentGroupId)),
    [groups],
  );

  const assignedStudents = useMemo(
    () => rows.map((r) => r.student).filter(Boolean),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      const s = row.student;
      if (!s) return false;
      const matchesCycle = cycleFilter === "All" || s.cycle === cycleFilter;
      const matchesSubgroup =
        subgroupFilter === "ALL" ||
        (s.subgroups || []).some((sg) => sg.id === subgroupFilter);
      const matchesColor =
        colorFilter === "ALL" ||
        String(s.colorTag || "").toUpperCase() === colorFilter;
      const matchesSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.country || "").toLowerCase().includes(q) ||
        (s.major || "").toLowerCase().includes(q);
      return matchesCycle && matchesSubgroup && matchesColor && matchesSearch;
    });
  }, [rows, cycleFilter, subgroupFilter, colorFilter, search]);

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("MENTOR ROSTER", "МОИ СТУДЕНТЫ (МЕНТОР)")}
          </div>
          <h1>{tr("My Students", "Мои студенты")}</h1>
          <p>
            {tr(
              `Viewing students actively assigned to ${user?.fullName || "you"} as Mentor.`,
              `Отображаются студенты, закреплённые за ${user?.fullName || "вами"} как за ментором.`,
            )}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowGroupsModal(true)}
          >
            <Layers size={15} />
            {tr("Manage Groups", "Группы")}
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={loadAssigned}
            disabled={loading}
          >
            <RefreshCw size={15} />
            {tr("Refresh", "Обновить")}
          </button>
        </div>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Assigned", "Всего студентов")}</span>
            <strong>{meta.total}</strong>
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
            {subgroups.length > 0 && (
              <WiseSelect
                ariaLabel={tr("Filter by subgroup", "Подгруппа")}
                value={subgroupFilter}
                onChange={setSubgroupFilter}
                options={[
                  { value: "ALL", label: tr("All Subgroups", "Все подгруппы") },
                  ...subgroups.map((sg) => ({ value: sg.id, label: sg.name })),
                ]}
                style={{ minWidth: 150 }}
              />
            )}

            <WiseSelect
              ariaLabel={tr("Filter by color tag", "Фильтр по цвету")}
              value={colorFilter}
              onChange={setColorFilter}
              options={[
                { value: "ALL", label: tr("All Colors", "Все цвета") },
                ...GROUP_COLOR_OPTIONS.map((c) => ({
                  value: c.key,
                  label: isRu ? c.ru : c.en,
                })),
              ]}
              style={{ minWidth: 135 }}
            />

            {cycleNames.length > 0 && (
              <WiseSelect
                ariaLabel={tr("Filter by admission cycle", "Фильтр по циклу")}
                value={cycleFilter}
                onChange={setCycleFilter}
                options={[
                  { value: "All", label: tr("All Cycles", "Все циклы") },
                  ...cycleNames.map((c) => ({ value: c, label: c })),
                ]}
                style={{ minWidth: 150 }}
              />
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
                ? tr("No students have been assigned to you yet.", "За вами пока не закреплено ни одного студента.")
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
                    <th>{tr("Country", "Страна")}</th>
                    <th>{tr("Major & Cycle", "Специальность и цикл")}</th>
                    <th>{tr("Assigned Curator", "Куратор")}</th>
                    <th>{tr("Progress", "Прогресс")}</th>
                    <th>{tr("Presence", "Присутствие")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Actions", "Действия")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => {
                    const stu = row.student;
                    return (
                      <tr key={row.assignmentId}>
                        <td>
                          <div className={styles.personCell}>
                            <div className={styles.avatarSm}>{stu.initials}</div>
                            <div className={styles.personMeta}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                <Link
                                  href={`/mentor/students/${stu.id}`}
                                  style={{
                                    color: "var(--wise-navy)",
                                    fontWeight: 650,
                                    textDecoration: "none",
                                  }}
                                >
                                  {stu.name}
                                </Link>
                                <StudentColorTagBadge colorTag={stu.colorTag} compact />
                              </div>
                              <span>{stu.email}</span>
                              {stu.subgroups?.length > 0 && (
                                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                                  {stu.subgroups.map((sg) => (
                                    <GroupColorBadge
                                      key={sg.id}
                                      name={sg.name}
                                      color={sg.color}
                                      parentName={sg.parentGroupName}
                                      compact
                                    />
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          {stu.targetCountries?.length > 0
                            ? stu.targetCountries.join(", ")
                            : stu.targetCountry || stu.country || "—"}
                        </td>
                        <td>
                          <div className={styles.personMeta}>
                            <strong>{stu.major || tr("Undecided", "Не указана")}</strong>
                            <span>{stu.cycle || "—"}</span>
                          </div>
                        </td>
                        <td>
                          {stu.primaryCurator?.curatorName ? (
                            <span
                              className={`${styles.badge} ${styles.badgeBlue}`}
                              style={{ fontWeight: 600 }}
                            >
                              {stu.primaryCurator.curatorName}
                            </span>
                          ) : (
                            <span style={{ fontSize: 12, color: "var(--wise-muted)" }}>
                              {tr("Not assigned", "Не назначен")}
                            </span>
                          )}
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
                          <PresenceBadge
                            presence={stu.presence}
                            lastSeenAt={stu.lastSeenAt}
                            compact
                          />
                        </td>
                        <td>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
                            <StatusBadge value={stu.status} />
                            <RoadmapStatusBadge
                              roadmapUrl={stu.roadmapUrl}
                              showAction
                              compact
                            />
                          </div>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <div className={styles.rowActions} style={{ justifyContent: "flex-end" }}>
                            <Link
                              href={`/mentor/students/${stu.id}`}
                              className={styles.smallButton}
                            >
                              <Eye size={13} />
                              {tr("Open Profile", "Профиль")}
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {meta.totalPages > 1 && (
              <div className={styles.paginationBar}>
                <span className={styles.paginationRange}>
                  {tr(`Page ${meta.page} of ${meta.totalPages}`, `Стр. ${meta.page} из ${meta.totalPages}`)}
                </span>
                <div className={styles.paginationControls}>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} />
                    {tr("Previous", "Назад")}
                  </button>
                  <button
                    type="button"
                    className={styles.smallButton}
                    disabled={page >= meta.totalPages}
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

      <StudentGroupsManager
        open={showGroupsModal}
        onClose={() => setShowGroupsModal(false)}
        students={assignedStudents}
        onChanged={loadAssigned}
      />
    </div>
  );
}
