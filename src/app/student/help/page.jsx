"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, HelpCircle, Mail, Phone, Sparkles, UserCheck } from "lucide-react";

import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "../resources/Resources.module.css";
import adminStyles from "../../admin/Admin.module.css";
import { useAuth } from "../../providers/AuthProvider";
import { useLanguage } from "../../../i18n/LanguageContext";
import { studentsApi } from "../../../lib/services/studentsApi";

const STUDENT_FAQS = [
  {
    qEn: "How do I submit an assignment or upload a revised draft?",
    qRu: "Как отправить задание или загрузить доработанную версию?",
    aEn: "Open the Assignments page, click your task, attach documents or enter your response/link, and click Submit for Review. Your previous submission attempts are always preserved in history.",
    aRu: "Откройте раздел «Задания», выберите нужную задачу, прикрепите файл или добавьте ответ/ссылку и нажмите «Отправить на проверку». Все прошлые попытки сохраняются в истории.",
  },
  {
    qEn: "Can I change my own assignment or application deadline?",
    qRu: "Могу ли я самостоятельно изменить дедлайн задания?",
    aEn: "No. Deadlines are managed by your Curator, Mentor, or Admin so your admission schedule stays synchronized. Contact the responsible person if you need an extension.",
    aRu: "Нет. Дедлайны управляются вашим куратором, ментором или администратором, чтобы план поступления оставался актуальным. Свяжитесь с ответственным специалистом, если нужен перенос.",
  },
  {
    qEn: "How is my overall progress percentage calculated?",
    qRu: "Как рассчитывается мой общий процент прогресса?",
    aEn: "Your progress is calculated from your weighted admission goals confirmed by your Curator or Mentor. Submitting a goal for review lets the responsible reviewer approve its completion.",
    aRu: "Ваш прогресс рассчитывается по весам целей поступления, подтверждённых вашим куратором или ментором. Отправьте цель на проверку после завершения всех этапов.",
  },
  {
    qEn: "Where can I find templates, essay guides, and test prep materials?",
    qRu: "Где найти гайды по эссе, шаблоны и материалы для подготовки?",
    aEn: "Visit the Resources page in your sidebar. You can filter by category or language, bookmark materials, and mark lessons as completed.",
    aRu: "Перейдите в раздел «Материалы» в боковом меню. Вы можете фильтровать материалы по категориям и языку, сохранять закладки и отмечать изученные уроки.",
  },
];

export default function StudentHelpPage() {
  const { user } = useAuth();
  const { tr, lang } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openIndex, setOpenIndex] = useState(0);
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    if (!user?.studentProfileId) return;
    let active = true;
    studentsApi
      .getById(user.studentProfileId)
      .then((detail) => {
        if (active) setProfile(detail);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.studentProfileId]);

  const primaryCurator = profile?.primaryCurator || null;
  const assignedMentor = profile?.assignedMentor || null;

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <div className={styles.page}>
          <section className={adminStyles.pageHeader}>
            <div>
              <div className={adminStyles.eyebrow}>
                <span className={adminStyles.eyebrowDot} />
                {tr("HELP & SUPPORT", "ПОМОЩЬ И ПОДДЕРЖКА")}
              </div>
              <h1>{tr("Help Center & Support Contacts", "Помощь и контакты команды")}</h1>
              <p>
                {tr(
                  "Find answers to common admissions platform questions or reach out to your assigned Curator or Mentor.",
                  "Ответы на частые вопросы по работе с платформой и контакты ваших куратора и ментора.",
                )}
              </p>
            </div>
          </section>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 18, alignItems: "start" }}>
            <section className={adminStyles.panel}>
              <div className={adminStyles.panelHeader}>
                <div>
                  <h2>
                    <HelpCircle size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
                    {tr("Frequently Asked Questions", "Частые вопросы")}
                  </h2>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {STUDENT_FAQS.map((item, idx) => {
                  const isOpen = openIndex === idx;
                  return (
                    <div
                      key={item.qEn}
                      style={{
                        border: "1px solid var(--wise-border)",
                        borderRadius: 12,
                        overflow: "hidden",
                        background: "var(--wise-surface)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenIndex(isOpen ? -1 : idx)}
                        style={{
                          width: "100%",
                          padding: "14px 16px",
                          background: isOpen ? "var(--wise-surface-alt)" : "var(--wise-surface)",
                          border: 0,
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          textAlign: "left",
                          fontWeight: 650,
                          fontSize: 14,
                          color: "var(--wise-navy)",
                          cursor: "pointer",
                        }}
                      >
                        <span>{lang === "ru" ? item.qRu : item.qEn}</span>
                        {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                      {isOpen && (
                        <div style={{ padding: "0 16px 14px", fontSize: 13.5, color: "var(--wise-text-secondary)", lineHeight: 1.6 }}>
                          {lang === "ru" ? item.aRu : item.aEn}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <section className={adminStyles.panel}>
              <div className={adminStyles.panelHeader}>
                <div>
                  <h2>
                    <UserCheck size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
                    {tr("My Curator", "Мой куратор")}
                  </h2>
                </div>
              </div>

              {primaryCurator ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ fontSize: 17, fontWeight: 750, color: "var(--wise-navy)" }}>
                    {primaryCurator.curatorName}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      padding: 12,
                      borderRadius: 12,
                      background: "var(--wise-surface-alt)",
                      border: "1px solid var(--wise-border)",
                    }}
                  >
                    <a
                      href={primaryCurator.curatorPhone ? `tel:${primaryCurator.curatorPhone}` : undefined}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        color: primaryCurator.curatorPhone ? "var(--wise-navy)" : "var(--wise-muted)",
                        fontSize: 14,
                        fontWeight: 650,
                        textDecoration: "none",
                      }}
                    >
                      <Phone size={15} color="var(--wise-accent-text)" />
                      <span>
                        {primaryCurator.curatorPhone ||
                          tr("Phone number not provided yet", "Номер телефона пока не указан")}
                      </span>
                    </a>
                    {primaryCurator.curatorEmail && (
                      <a
                        href={`mailto:${primaryCurator.curatorEmail}`}
                        style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--wise-accent-text)", fontSize: 13.5, textDecoration: "none" }}
                      >
                        <Mail size={15} />
                        {primaryCurator.curatorEmail}
                      </a>
                    )}
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--wise-muted)", lineHeight: 1.55 }}>
                    {tr(
                      "Contact your Curator regarding Curator-assigned homework, deadlines, admission plan, and university applications.",
                      "Обращайтесь к куратору по заданиям куратора, дедлайнам, плану поступления и заявкам в вузы.",
                    )}
                  </p>
                </div>
              ) : (
                <p style={{ fontSize: 13.5, color: "var(--wise-muted)" }}>
                  {tr(
                    "Your Curator will appear here as soon as an advisor is assigned to your profile.",
                    "Контакты вашего куратора появятся здесь сразу после назначения.",
                  )}
                </p>
              )}
            </section>

            <section className={adminStyles.panel}>
              <div className={adminStyles.panelHeader}>
                <div>
                  <h2>
                    <Sparkles size={16} style={{ verticalAlign: "middle", marginRight: 6, color: "var(--wise-purple-text)" }} />
                    {tr("My Mentor", "Мой ментор")}
                  </h2>
                </div>
              </div>

              {assignedMentor ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ fontSize: 17, fontWeight: 750, color: "var(--wise-navy)" }}>
                    {assignedMentor.mentorName}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                      padding: 12,
                      borderRadius: 12,
                      background: "var(--wise-purple-bg)",
                      border: "1px solid var(--wise-purple-border)",
                    }}
                  >
                    <a
                      href={assignedMentor.mentorPhone ? `tel:${assignedMentor.mentorPhone}` : undefined}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        color: assignedMentor.mentorPhone ? "var(--wise-navy)" : "var(--wise-muted)",
                        fontSize: 14,
                        fontWeight: 650,
                        textDecoration: "none",
                      }}
                    >
                      <Phone size={15} color="var(--wise-purple-text)" />
                      <span>
                        {assignedMentor.mentorPhone ||
                          tr("Phone number not provided yet", "Номер телефона пока не указан")}
                      </span>
                    </a>
                    {assignedMentor.mentorEmail && (
                      <a
                        href={`mailto:${assignedMentor.mentorEmail}`}
                        style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--wise-purple-text)", fontSize: 13.5, textDecoration: "none" }}
                      >
                        <Mail size={15} />
                        {assignedMentor.mentorEmail}
                      </a>
                    )}
                  </div>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--wise-muted)", lineHeight: 1.55 }}>
                    {tr(
                      "Contact your Mentor regarding Mentor-assigned homework, mentorship sessions, and feedback.",
                      "Обращайтесь к ментору по заданиям ментора, менторским сессиям и обратной связи.",
                    )}
                  </p>
                </div>
              ) : (
                <p style={{ fontSize: 13.5, color: "var(--wise-muted)" }}>
                  {tr(
                    "Your Mentor will appear here once assigned by the administration.",
                    "Контакты вашего ментора появятся здесь после назначения администрацией.",
                  )}
                </p>
              )}
            </section>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
