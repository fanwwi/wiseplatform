"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Search,
  Eye,
  AlertCircle,
  Clock3,
  CheckCircle2,
} from "lucide-react";

import styles from "../../admin/Admin.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { StatusBadge } from "../../admin/components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

export default function CuratorStudentsPage() {
  const { currentCurator, students, assignments } = useAdmin();
  const { tr, translateStatus } = useLanguage();

  const [statusFilter, setStatusFilter] = useState("All");
  const [cycleFilter, setCycleFilter] = useState("All");
  const [search, setSearch] = useState("");

  const myStudents = useMemo(
    () => students.filter((s) => s.curatorId === currentCurator?.id),
    [students, currentCurator],
  );

  const studentStats = useMemo(() => {
    const map = {};
    myStudents.forEach((stu) => {
      const stuAsgs = assignments.filter(
        (a) =>
          !a.archived &&
          (a.studentId === stu.id || a.assignedStudentIds?.includes(stu.id)),
      );
      map[stu.id] = {
        overdue: stuAsgs.filter((a) => a.status === "Overdue").length,
        pendingReview: stuAsgs.filter((a) =>
          ["Submitted", "Under Review", "Revision Required"].includes(a.status),
        ).length,
      };
    });
    return map;
  }, [myStudents, assignments]);

  const cycles = useMemo(
    () => Array.from(new Set(myStudents.map((s) => s.cycle))),
    [myStudents],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myStudents.filter((s) => {
      const matchesStatus =
        statusFilter === "All" || s.status === statusFilter;
      const matchesCycle = cycleFilter === "All" || s.cycle === cycleFilter;
      const matchesSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.country.toLowerCase().includes(q) ||
        s.major.toLowerCase().includes(q);
      return matchesStatus && matchesCycle && matchesSearch;
    });
  }, [myStudents, statusFilter, cycleFilter, search]);

  if (!currentCurator) return null;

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
              `Viewing only students assigned to ${currentCurator.name}. Student accounts and curator assignments are managed by Admin.`,
              `Отображаются только студенты, назначенные ${currentCurator.name}. Учётные записи и переназначение кураторов управляются Администратором.`,
            )}
          </p>
        </div>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Total Assigned", "Всего назначено")}</span>
            <strong>{myStudents.length}</strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("Active Students", "Активные студенты")}</span>
            <strong>
              {myStudents.filter((s) => s.status === "Active").length}
            </strong>
          </div>
        </div>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.danger}`}>
            <AlertCircle size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>{tr("With Overdue Tasks", "С просрочками")}</span>
            <strong>
              {
                myStudents.filter(
                  (s) => (studentStats[s.id]?.overdue || 0) > 0,
                ).length
              }
            </strong>
          </div>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", "Active", "Archived"].map((tab) => (
              <button
                key={tab}
                type="button"
                className={`${styles.filterPill} ${
                  statusFilter === tab ? styles.filterPillActive : ""
                }`}
                onClick={() => setStatusFilter(tab)}
              >
                {translateStatus(tab)}
              </button>
            ))}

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

        {filtered.length === 0 ? (
          <div className={styles.emptyState}>
            <Users size={30} />
            <h3>{tr("No assigned students found", "Назначенные студенты не найдены")}</h3>
            <p>{tr("Adjust search or filters.", "Измените поисковый запрос или фильтры.")}</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{tr("Student", "Студент")}</th>
                  <th>{tr("Country", "Страна")}</th>
                  <th>{tr("Major & Cycle", "Специальность и цикл")}</th>
                  <th>{tr("Progress", "Прогресс")}</th>
                  <th>{tr("Overdue", "Просрочки")}</th>
                  <th>{tr("Pending Review", "На проверке")}</th>
                  <th>{tr("Status", "Статус")}</th>
                  <th style={{ textAlign: "right" }}>{tr("Open", "Открыть")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((stu) => {
                  const st = studentStats[stu.id] || {
                    overdue: 0,
                    pendingReview: 0,
                  };
                  return (
                    <tr key={stu.id}>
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
                      <td>{stu.country}</td>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{stu.major}</strong>
                          <span>{stu.cycle}</span>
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
                        <span
                          className={`${styles.badge} ${
                            st.overdue > 0
                              ? styles.badgeDanger
                              : styles.badgeSuccess
                          }`}
                        >
                          {st.overdue}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            st.pendingReview > 0
                              ? styles.badgeBlue
                              : styles.badgeMuted
                          }`}
                        >
                          <Clock3 size={11} style={{ marginRight: 4 }} />
                          {st.pendingReview}
                        </span>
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
                          {tr("Open Profile", "Открыть профиль")}
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
