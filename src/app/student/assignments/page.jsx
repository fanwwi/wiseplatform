"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  ClipboardList,
  Clock3,
  CheckCircle2,
  AlertCircle,
  FileText,
  ExternalLink,
  CalendarDays,
  ChevronRight,
  Paperclip,
  UploadCloud,
  RefreshCw,
  Trash2,
  History,
  Target,
} from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Assignments.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { useAdmin } from "../../admin/context/AdminContext";
import { Modal, StatusBadge } from "../../admin/components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

const filters = [
  "All",
  "Assigned",
  "In Progress",
  "Submitted",
  "Under Review",
  "Revision Required",
  "Approved",
  "Overdue",
];

function formatDate(date, tr) {
  if (!date) return tr ? tr("No deadline", "Без срока") : "No deadline";
  return new Date(`${date}T12:00:00`).toLocaleDateString(
    tr ? tr("en-US", "ru-RU") : "en-US",
    {
      month: "short",
      day: "numeric",
      year: "numeric",
    },
  );
}

export default function StudentAssignmentsPage() {
  const {
    students,
    curators,
    assignments,
    goals,
    toast,
    startAssignment,
    submitAssignmentAttempt,
  } = useAdmin();
  const { tr, translateStatus } = useLanguage();

  const student = students.find((s) => s.id === "stu-1") || students[0];
  const [activeFilter, setActiveFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [submitTarget, setSubmitTarget] = useState(null);
  const [submissionText, setSubmissionText] = useState("");
  const [externalLink, setExternalLink] = useState("");
  const [attachments, setAttachments] = useState([]);

  const studentAssignments = useMemo(() => {
    if (!student) return [];
    return assignments.filter(
      (a) =>
        !a.archived &&
        (a.studentId === student.id ||
          a.assignedStudentIds?.includes(student.id)),
    );
  }, [assignments, student]);

  const filteredAssignments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return studentAssignments.filter((assignment) => {
      const matchesFilter =
        activeFilter === "All" || assignment.status === activeFilter;

      const matchesSearch =
        !q ||
        assignment.title.toLowerCase().includes(q) ||
        assignment.category.toLowerCase().includes(q);

      return matchesFilter && matchesSearch;
    });
  }, [studentAssignments, activeFilter, search]);

  const counts = {
    all: studentAssignments.length,
    active: studentAssignments.filter((item) =>
      ["Assigned", "In Progress"].includes(item.status),
    ).length,
    approved: studentAssignments.filter((item) => item.status === "Approved")
      .length,
    revisionOrOverdue: studentAssignments.filter((item) =>
      ["Revision Required", "Overdue"].includes(item.status),
    ).length,
  };

  function openSubmissionModal(assignment) {
    setSubmitTarget(assignment);
    setSubmissionText("");
    setExternalLink("");
    setAttachments([]);
  }

  function handleFilePick(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const mapped = files.map((f, idx) => ({
      id: `att-${Date.now()}-${idx}`,
      name: f.name,
      size: `${Math.max(1, Math.round(f.size / 1024))} KB`,
      type: f.name.split(".").pop()?.toUpperCase() || "FILE",
    }));
    setAttachments((prev) => [...prev, ...mapped]);
    e.target.value = "";
  }

  function addDemoAttachment() {
    setAttachments((prev) => [
      ...prev,
      {
        id: `att-${Date.now()}`,
        name: `Revision_Draft_v${(submitTarget?.submissions?.length || 0) + 1}.pdf`,
        size: "215 KB",
        type: "PDF",
      },
    ]);
  }

  function handleSubmitWork(e) {
    e.preventDefault();
    if (!submitTarget) return;
    if (!submissionText.trim() && !externalLink.trim() && attachments.length === 0) {
      return;
    }
    submitAssignmentAttempt(
      submitTarget.id,
      {
        text: submissionText,
        externalLink,
        attachments,
      },
      student?.name || "Alex Morgan",
    );
    setSubmitTarget(null);
  }

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />

        <div className={styles.page}>
          <div className={styles.pageHeading}>
            <div>
              <div className={styles.breadcrumb}>
                <Link href="/student/dashboard">{tr("Dashboard", "Главная")}</Link>
                <ChevronRight size={14} />
                <Link href="/student">{tr("My Profile", "Мой профиль")}</Link>
                <ChevronRight size={14} />
                <span>{tr("Assignments", "Задания")}</span>
              </div>

              <h1>{tr("Assignments", "Задания")}</h1>
              <p>
                {tr(
                  "Track deadlines, submit multiple attachments or links, and review curator feedback.",
                  "Отслеживайте дедлайны, прикрепляйте файлы или ссылки и просматривайте отзывы куратора.",
                )}
              </p>
            </div>
          </div>

          <section className={styles.statsGrid}>
            <StatCard
              icon={<ClipboardList size={20} />}
              label={tr("Total assignments", "Всего заданий")}
              value={counts.all}
              color="blue"
            />
            <StatCard
              icon={<Clock3 size={20} />}
              label={tr("Assigned / In Progress", "Назначено / В работе")}
              value={counts.active}
              color="orange"
            />
            <StatCard
              icon={<CheckCircle2 size={20} />}
              label={tr("Approved", "Одобрено")}
              value={counts.approved}
              color="green"
            />
            <StatCard
              icon={<AlertCircle size={20} />}
              label={tr("Revision / Overdue", "Доработка / Просрочено")}
              value={counts.revisionOrOverdue}
              color="red"
            />
          </section>

          <section className={styles.contentCard}>
            <div className={styles.sectionHeader}>
              <div>
                <h2>{tr("Your assignments", "Ваши задания")}</h2>
                <p>
                  {tr(
                    "All submission attempts are saved in history and never overwritten",
                    "Все попытки сдачи сохраняются в истории и никогда не перезаписываются",
                  )}
                </p>
              </div>
              <span className={styles.totalCount}>
                {filteredAssignments.length} {tr("assignments", "заданий")}
              </span>
            </div>

            <div className={styles.toolbar}>
              <div className={styles.filters}>
                {filters.map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    className={`${styles.filterButton} ${
                      activeFilter === filter ? styles.filterActive : ""
                    }`}
                    onClick={() => setActiveFilter(filter)}
                  >
                    {translateStatus(filter)}
                    {filter === "All" && <span>{counts.all}</span>}
                  </button>
                ))}
              </div>

              <div className={styles.searchBox}>
                <Search size={17} />
                <input
                  type="text"
                  placeholder={tr("Search assignments...", "Поиск заданий...")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className={styles.assignmentList}>
              {filteredAssignments.length > 0 ? (
                filteredAssignments.map((assignment) => {
                  const curator = curators.find(
                    (c) => c.id === assignment.curatorId,
                  );
                  const linkedGoal = goals.find(
                    (g) => g.id === assignment.goalId,
                  );
                  const isRevision = assignment.status === "Revision Required";
                  const attemptsCount = (assignment.submissions || []).length;

                  return (
                    <div
                      key={assignment.id}
                      className={styles.assignmentCard}
                      style={
                        isRevision
                          ? {
                              borderColor: "#f7b5b5",
                              background: "#fffafa",
                            }
                          : undefined
                      }
                    >
                      <div
                        className={styles.assignmentIcon}
                        style={
                          isRevision
                            ? { background: "#ffeaea", color: "#d94a4a" }
                            : undefined
                        }
                      >
                        <FileText size={21} />
                      </div>

                      <div className={styles.assignmentInfo}>
                        <div className={styles.assignmentTitleRow}>
                          <h3>{assignment.title}</h3>
                          <StatusBadge value={assignment.status} />
                          {isRevision && (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                padding: "3px 8px",
                                borderRadius: 6,
                                background: "#ffe5e5",
                                color: "#c93535",
                                fontSize: 11,
                                fontWeight: 750,
                              }}
                            >
                              <AlertCircle size={12} />
                              {tr("Action Needed", "Требуется действие")}
                            </span>
                          )}
                        </div>

                        <p className={styles.description}>
                          {assignment.personalInstruction ||
                            assignment.description}
                        </p>

                        {isRevision && assignment.feedback && (
                          <div
                            style={{
                              marginTop: 8,
                              padding: "10px 12px",
                              borderRadius: 9,
                              border: "1px solid #ffd2d2",
                              background: "#fff1f1",
                              fontSize: 12.5,
                              color: "#9f2323",
                            }}
                          >
                            <strong>{tr("Curator Revision Comment:", "Замечание куратора:")}</strong>{" "}
                            {assignment.feedback}
                          </div>
                        )}

                        {!isRevision &&
                          assignment.status === "Approved" &&
                          assignment.feedback && (
                            <div
                              style={{
                                marginTop: 8,
                                padding: "8px 12px",
                                borderRadius: 9,
                                border: "1px solid #ccebd9",
                                background: "#f2fbf6",
                                fontSize: 12.5,
                                color: "#177049",
                              }}
                            >
                              <strong>{tr("Curator Feedback:", "Комментарий куратора:")}</strong>{" "}
                              {assignment.feedback}
                            </div>
                          )}

                        <div className={styles.assignmentMeta}>
                          <span>{assignment.category}</span>
                          <span className={styles.metaDot}>•</span>
                          <span>
                            {tr("Curator:", "Куратор:")} {curator ? curator.name : "WISE Team"}
                          </span>
                          <span className={styles.metaDot}>•</span>
                          <span>{attemptsCount} {tr("submission attempts", "попыток сдачи")}</span>
                          {linkedGoal && (
                            <>
                              <span className={styles.metaDot}>•</span>
                              <Link
                                href="/student/profile?tab=goals"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 4,
                                  color: "#1769ea",
                                  textDecoration: "none",
                                  fontWeight: 600,
                                }}
                              >
                                <Target size={12} />
                                {linkedGoal.title}
                              </Link>
                            </>
                          )}
                        </div>
                      </div>

                      <div className={styles.assignmentRight}>
                        <div className={styles.deadline}>
                          <CalendarDays size={15} />
                          <span>{formatDate(assignment.deadline, tr)}</span>
                        </div>

                        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                          {assignment.status === "Assigned" && (
                            <button
                              type="button"
                              className={adminStyles.smallButton}
                              onClick={() => startAssignment(assignment.id)}
                            >
                              {tr("Start Task", "Начать задание")}
                            </button>
                          )}

                          <button
                            type="button"
                            className={adminStyles.primaryButton}
                            style={{
                              height: 36,
                              padding: "0 14px",
                              fontSize: 12.5,
                              background: isRevision ? "#dc5252" : undefined,
                            }}
                            onClick={() => openSubmissionModal(assignment)}
                          >
                            {isRevision ? (
                              <>
                                <RefreshCw size={14} />
                                {tr("Resubmit", "Отправить доработку")}
                              </>
                            ) : attemptsCount > 0 ? (
                              <>
                                <History size={14} />
                                {tr("View / Resubmit", "История / Сдать ещё")}
                              </>
                            ) : (
                              <>
                                <UploadCloud size={14} />
                                {tr("Submit Work", "Сдать работу")}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className={styles.emptyState}>
                  <ClipboardList size={32} />
                  <h3>{tr("No assignments found", "Задания не найдены")}</h3>
                  <p>{tr("Try changing your search or selected filter.", "Попробуйте изменить поиск или выбранный фильтр.")}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setActiveFilter("All");
                    }}
                  >
                    {tr("Clear filters", "Сбросить фильтры")}
                  </button>
                </div>
              )}
            </div>
          </section>

          <div className={styles.bottomNote}>
            <div className={styles.noteIcon}>
              <AlertCircle size={19} />
            </div>
            <div>
              <strong>{tr("Need help with an assignment?", "Нужна помощь с заданием?")}</strong>
              <p>
                {tr(
                  <>
                    Check your{" "}
                    <Link href="/student/messages" style={{ color: "#1769ea" }}>
                      Notifications
                    </Link>{" "}
                    for curator updates or review your{" "}
                    <Link href="/student" style={{ color: "#1769ea" }}>
                      My Profile
                    </Link>{" "}
                    roadmap.
                  </>,
                  <>
                    Проверьте{" "}
                    <Link href="/student/messages" style={{ color: "#1769ea" }}>
                      Уведомления
                    </Link>{" "}
                    на наличие комментариев куратора или откройте{" "}
                    <Link href="/student" style={{ color: "#1769ea" }}>
                      Мой профиль
                    </Link>
                    .
                  </>,
                )}
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Submission & Resubmission Modal */}
      {submitTarget && (
        <Modal
          title={
            submitTarget.status === "Revision Required"
              ? tr(`Resubmit: ${submitTarget.title}`, `Доработка: ${submitTarget.title}`)
              : tr(`Submit Work: ${submitTarget.title}`, `Сдача работы: ${submitTarget.title}`)
          }
          subtitle={`${tr("Deadline:", "Дедлайн:")} ${submitTarget.deadline} · ${tr("Previous attempts:", "Предыдущих попыток:")} ${
            (submitTarget.submissions || []).length
          }`}
          onClose={() => setSubmitTarget(null)}
          maxWidth={640}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {submitTarget.status === "Revision Required" &&
              submitTarget.feedback && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    border: "1px solid #ffd2d2",
                    background: "#fff1f1",
                    fontSize: 13,
                    color: "#9f2323",
                  }}
                >
                  <strong>{tr("Curator requested revision:", "Куратор запросил доработку:")}</strong>{" "}
                  {submitTarget.feedback}
                </div>
              )}

            <form onSubmit={handleSubmitWork}>
              <div className={adminStyles.formField}>
                <label>{tr("Text Response", "Текстовый ответ")}</label>
                <textarea
                  value={submissionText}
                  onChange={(e) => setSubmissionText(e.target.value)}
                  placeholder={tr("Write your response, reflection, or summary of changes...", "Напишите ответ, пояснения или описание внесённых изменений...")}
                />
              </div>

              <div className={adminStyles.formField}>
                <label>{tr("External Link (Google Docs, GitHub, Drive, etc.)", "Внешняя ссылка (Google Docs, GitHub, Drive и др.)")}</label>
                <input
                  type="url"
                  value={externalLink}
                  onChange={(e) => setExternalLink(e.target.value)}
                  placeholder="https://docs.google.com/..."
                />
              </div>

              <div className={adminStyles.formField}>
                <label>{tr("Attachments (Multiple Files Supported)", "Вложения (можно прикрепить несколько файлов)")}</label>
                <div
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    border: "1.5px dashed #bfd4f8",
                    background: "#f8fbff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <label
                    className={adminStyles.secondaryButton}
                    style={{ cursor: "pointer" }}
                  >
                    <UploadCloud size={15} />
                    {tr("Choose Files", "Выбрать файлы")}
                    <input
                      type="file"
                      multiple
                      onChange={handleFilePick}
                      style={{ display: "none" }}
                    />
                  </label>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    onClick={addDemoAttachment}
                  >
                    <Paperclip size={13} />
                    {tr("+ Attach Sample File", "+ Прикрепить демо-файл")}
                  </button>
                </div>

                {attachments.length > 0 && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      marginTop: 10,
                    }}
                  >
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "7px 10px",
                          borderRadius: 8,
                          background: "#f5f8fd",
                          border: "1px solid #e4ecf8",
                          fontSize: 12.5,
                        }}
                      >
                        <span>
                          <Paperclip
                            size={12}
                            style={{ verticalAlign: "-2px", marginRight: 6 }}
                          />
                          <strong>{att.name}</strong> ({att.size})
                        </span>
                        <button
                          type="button"
                          className={adminStyles.iconActionBtn}
                          onClick={() =>
                            setAttachments((prev) =>
                              prev.filter((x) => x.id !== att.id),
                            )
                          }
                          aria-label={tr(`Remove ${att.name}`, `Удалить ${att.name}`)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className={adminStyles.modalActions}>
                <button
                  type="button"
                  className={adminStyles.secondaryButton}
                  onClick={() => setSubmitTarget(null)}
                >
                  {tr("Cancel", "Отмена")}
                </button>
                <button
                  type="submit"
                  className={adminStyles.primaryButton}
                  style={
                    submitTarget.status === "Revision Required"
                      ? { background: "#dc5252" }
                      : undefined
                  }
                >
                  {submitTarget.status === "Revision Required" ||
                  (submitTarget.submissions || []).length > 0
                    ? tr("Resubmit Work", "Отправить повторно")
                    : tr("Submit Assignment", "Сдать задание")}
                </button>
              </div>
            </form>

            {/* Submission History (Never overwritten!) */}
            {(submitTarget.submissions || []).length > 0 && (
              <div
                style={{
                  paddingTop: 14,
                  borderTop: "1px solid #e8edf5",
                }}
              >
                <strong
                  style={{
                    display: "block",
                    fontSize: 13,
                    color: "#172b4d",
                    marginBottom: 8,
                  }}
                >
                  {tr(
                    `Submission History (${submitTarget.submissions.length} saved versions)`,
                    `История попыток (сохранено версий: ${submitTarget.submissions.length})`,
                  )}
                </strong>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    maxHeight: 200,
                    overflowY: "auto",
                  }}
                >
                  {submitTarget.submissions.map((sub) => (
                    <div
                      key={sub.id}
                      style={{
                        padding: 11,
                        borderRadius: 9,
                        border: "1px solid #e8edf5",
                        background: "#f9fbff",
                        fontSize: 12.5,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          color: "#64748b",
                          marginBottom: 4,
                        }}
                      >
                        <strong>{tr("Attempt", "Попытка")} #{sub.attemptNumber}</strong>
                        <span>{sub.submittedAt}</span>
                      </div>
                      {sub.text && (
                        <p style={{ margin: "0 0 6px", color: "#27364b" }}>
                          {sub.text}
                        </p>
                      )}
                      {sub.externalLink && (
                        <a
                          href={sub.externalLink}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            color: "#1769ea",
                            marginBottom: 4,
                          }}
                        >
                          <ExternalLink size={12} />
                          {sub.externalLink}
                        </a>
                      )}
                      {(sub.attachments || []).length > 0 && (
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 6,
                            marginTop: 4,
                          }}
                        >
                          {sub.attachments.map((att) => (
                            <span
                              key={att.id}
                              className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}
                            >
                              {att.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {toast && (
        <div className={adminStyles.toast} role="status" aria-live="polite">
          <CheckCircle2 size={17} color="#4ade80" />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, color }) {
  return (
    <div className={styles.statCard}>
      <div className={`${styles.statIcon} ${styles[color]}`}>{icon}</div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}
