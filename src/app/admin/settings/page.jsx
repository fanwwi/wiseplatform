"use client";

import { useState } from "react";
import {
  UserRound,
  CalendarDays,
  Users,
  ClipboardList,
  BookOpen,
  Bell,
  Save,
  Plus,
  Trash2,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { StatusBadge } from "../components/AdminUI";
import { useLanguage } from "../../../i18n/LanguageContext";

const settingsTabs = [
  { id: "profile", en: "Admin Profile", ru: "Профиль администратора", icon: UserRound },
  { id: "cycles", en: "Admission Cycles", ru: "Циклы поступления", icon: CalendarDays },
  { id: "groups", en: "Groups", ru: "Группы", icon: Users },
  { id: "assignmentCategories", en: "Assignment Categories", ru: "Категории заданий", icon: ClipboardList },
  { id: "resourceCategories", en: "Resource Categories", ru: "Категории материалов", icon: BookOpen },
  { id: "notifications", en: "Notification Preferences", ru: "Уведомления", icon: Bell },
];

export default function AdminSettingsPage() {
  const { settings, updateSettings, showToast } = useAdmin();
  const { tr } = useLanguage();

  const [activeTab, setActiveTab] = useState("profile");
  const [profileForm, setProfileForm] = useState({
    adminName: settings.adminName,
    adminEmail: settings.adminEmail,
    adminRole: settings.adminRole,
    platformName: settings.platformName,
  });

  const [newCycleName, setNewCycleName] = useState("");
  const [newCycleDeadline, setNewCycleDeadline] = useState("2027-09-01");

  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupDesc, setNewGroupDesc] = useState("");

  const [newAssignCat, setNewAssignCat] = useState("");
  const [newResourceCat, setNewResourceCat] = useState("");

  function handleSaveProfile(e) {
    e.preventDefault();
    updateSettings(profileForm);
  }

  function handleToggle(key) {
    updateSettings({ [key]: !settings[key] });
  }

  function handleAddCycle(e) {
    e.preventDefault();
    if (!newCycleName.trim()) return;
    updateSettings({
      cycles: [
        {
          id: `cyc-${Date.now()}`,
          name: newCycleName.trim(),
          status: "Active",
          deadline: newCycleDeadline,
        },
        ...settings.cycles,
      ],
    });
    setNewCycleName("");
  }

  function handleToggleCycle(id) {
    updateSettings({
      cycles: settings.cycles.map((c) =>
        c.id === id
          ? { ...c, status: c.status === "Active" ? "Closed" : "Active" }
          : c,
      ),
    });
  }

  function handleAddGroup(e) {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    updateSettings({
      groups: [
        ...settings.groups,
        {
          id: `grp-${Date.now()}`,
          name: newGroupName.trim(),
          description: newGroupDesc.trim() || "Student cohort",
        },
      ],
    });
    setNewGroupName("");
    setNewGroupDesc("");
  }

  function handleRemoveGroup(id) {
    updateSettings({
      groups: settings.groups.filter((g) => g.id !== id),
    });
  }

  function handleAddCategory(field, value, reset) {
    const clean = value.trim();
    if (!clean) return;
    if (settings[field].includes(clean)) {
      showToast(tr("Category already exists", "Категория уже существует"), "warning");
      return;
    }
    updateSettings({ [field]: [...settings[field], clean] });
    reset("");
  }

  function handleRemoveCategory(field, cat) {
    updateSettings({
      [field]: settings[field].filter((item) => item !== cat),
    });
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            {tr("PLATFORM CONFIGURATION", "НАСТРОЙКИ ПЛАТФОРМЫ")}
          </div>
          <h1>{tr("Settings", "Настройки")}</h1>
          <p>
            {tr(
              "Configure admin profile, admission cycles, student groups, categories, and notification preferences.",
              "Настройка профиля администратора, циклов поступления, групп студентов, категорий и уведомлений.",
            )}
          </p>
        </div>
      </section>

      <div className={styles.tabsBar} role="tablist" aria-label={tr("Settings tabs", "Разделы настроек")}>
        {settingsTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`${styles.tabBtn} ${
                active ? styles.tabBtnActive : ""
              }`}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={15} />
              {tr(tab.en, tab.ru)}
            </button>
          );
        })}
      </div>

      {activeTab === "profile" && (
        <form className={styles.panel} onSubmit={handleSaveProfile}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Admin Profile", "Профиль администратора")}</h2>
              <p>
                {tr(
                  "Updates reflect immediately in the Admin Sidebar and Header.",
                  "Изменения сразу отображаются в шапке и боковой панели администратора.",
                )}
              </p>
            </div>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.formField}>
              <label>{tr("Full Name", "Полное имя")}</label>
              <input
                required
                value={profileForm.adminName}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, adminName: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Email", "Email")}</label>
              <input
                type="email"
                required
                value={profileForm.adminEmail}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, adminEmail: e.target.value }))
                }
              />
            </div>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.formField}>
              <label>{tr("Role Title", "Должность")}</label>
              <input
                value={profileForm.adminRole}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, adminRole: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Platform Display Name", "Название платформы")}</label>
              <input
                value={profileForm.platformName}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, platformName: e.target.value }))
                }
              />
            </div>
          </div>

          <div className={styles.modalActions}>
            <button type="submit" className={styles.primaryButton}>
              <Save size={15} />
              {tr("Save profile", "Сохранить профиль")}
            </button>
          </div>
        </form>
      )}

      {activeTab === "cycles" && (
        <div className={styles.twoColGrid}>
          <section className={styles.panelFlush}>
            <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
              <div>
                <h2>{tr("Admission Cycles", "Циклы поступления")}</h2>
                <p>{tr("Manage active and closed application terms", "Управление активными и закрытыми циклами подачи")}</p>
              </div>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Cycle", "Цикл")}</th>
                    <th>{tr("Deadline", "Дедлайн")}</th>
                    <th>{tr("Status", "Статус")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Action", "Действие")}</th>
                  </tr>
                </thead>
                <tbody>
                  {settings.cycles.map((cyc) => (
                    <tr key={cyc.id}>
                      <td>
                        <strong>{cyc.name}</strong>
                      </td>
                      <td>{cyc.deadline}</td>
                      <td>
                        <StatusBadge value={cyc.status} />
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => handleToggleCycle(cyc.id)}
                        >
                          {cyc.status === "Active" ? tr("Close", "Закрыть") : tr("Reopen", "Открыть")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <form className={styles.panel} onSubmit={handleAddCycle}>
            <div className={styles.panelHeader}>
              <div>
                <h2>{tr("Add Admission Cycle", "Добавить цикл поступления")}</h2>
                <p>{tr("Open a new admissions cohort", "Создать новую волну поступления")}</p>
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Cycle Name", "Название цикла")}</label>
              <input
                required
                value={newCycleName}
                onChange={(e) => setNewCycleName(e.target.value)}
                placeholder={tr("e.g. Fall 2028", "напр. Fall 2028")}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Primary Cutoff Date", "Основной дедлайн")}</label>
              <input
                type="date"
                value={newCycleDeadline}
                onChange={(e) => setNewCycleDeadline(e.target.value)}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="submit" className={styles.primaryButton}>
                <Plus size={15} />
                {tr("Create cycle", "Создать цикл")}
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "groups" && (
        <div className={styles.twoColGrid}>
          <section className={styles.panelFlush}>
            <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
              <div>
                <h2>{tr("Student Groups", "Группы студентов")}</h2>
                <p>{tr("Cohorts used for targeted resources and notifications", "Когорты для адресных материалов и уведомлений")}</p>
              </div>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>{tr("Group Name", "Название группы")}</th>
                    <th>{tr("Description", "Описание")}</th>
                    <th style={{ textAlign: "right" }}>{tr("Remove", "Удалить")}</th>
                  </tr>
                </thead>
                <tbody>
                  {settings.groups.map((grp) => (
                    <tr key={grp.id}>
                      <td>
                        <strong>{grp.name}</strong>
                      </td>
                      <td>{grp.description}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                          onClick={() => handleRemoveGroup(grp.id)}
                          aria-label={tr(`Remove ${grp.name}`, `Удалить ${grp.name}`)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <form className={styles.panel} onSubmit={handleAddGroup}>
            <div className={styles.panelHeader}>
              <div>
                <h2>{tr("Create Student Group", "Создать группу студентов")}</h2>
                <p>{tr("Organize students by track or preparation focus", "Объединяйте студентов по треку или профилю подготовки")}</p>
              </div>
            </div>
            <div className={styles.formField}>
              <label>{tr("Group Name *", "Название группы *")}</label>
              <input
                required
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder={tr("e.g. Ivy League Early Action", "напр. Ivy League Early Action")}
              />
            </div>
            <div className={styles.formField}>
              <label>{tr("Description", "Описание")}</label>
              <input
                value={newGroupDesc}
                onChange={(e) => setNewGroupDesc(e.target.value)}
                placeholder={tr("Short summary...", "Краткое описание...")}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="submit" className={styles.primaryButton}>
                <Plus size={15} />
                {tr("Add group", "Добавить группу")}
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "assignmentCategories" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Assignment Categories", "Категории заданий")}</h2>
              <p>{tr("Categories available when creating or filtering assignments", "Категории для создания и фильтрации заданий")}</p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddCategory(
                "assignmentCategories",
                newAssignCat,
                setNewAssignCat,
              );
            }}
            style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap" }}
          >
            <input
              style={{
                flex: 1,
                minWidth: 180,
                height: 40,
                padding: "0 12px",
                border: "1px solid #e8edf5",
                borderRadius: 9,
                fontSize: 13,
              }}
              placeholder={tr("New assignment category...", "Новая категория заданий...")}
              value={newAssignCat}
              onChange={(e) => setNewAssignCat(e.target.value)}
            />
            <button type="submit" className={styles.primaryButton}>
              <Plus size={15} />
              {tr("Add category", "Добавить категорию")}
            </button>
          </form>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {settings.assignmentCategories.map((cat) => (
              <span
                key={cat}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "7px 12px",
                  borderRadius: 9,
                  border: "1px solid #e8edf5",
                  background: "#f8fafd",
                  fontSize: 13,
                  fontWeight: 600,
                  color: "#172b4d",
                }}
              >
                {cat}
                <button
                  type="button"
                  onClick={() =>
                    handleRemoveCategory("assignmentCategories", cat)
                  }
                  aria-label={`Remove ${cat}`}
                  style={{
                    border: 0,
                    background: "transparent",
                    color: "#94a3b8",
                    cursor: "pointer",
                    display: "inline-flex",
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </span>
            ))}
          </div>
        </section>
      )}

      {activeTab === "resourceCategories" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Resource Categories", "Категории материалов")}</h2>
              <p>{tr("Categories available in the Resources library", "Категории, доступные в библиотеке материалов")}</p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAddCategory(
                "resourceCategories",
                newResourceCat,
                setNewResourceCat,
              );
            }}
            style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap" }}
          >
            <input
              style={{
                flex: 1,
                minWidth: 180,
                height: 40,
                padding: "0 12px",
                border: "1px solid #e8edf5",
                borderRadius: 9,
                fontSize: 13,
              }}
              placeholder={tr("New resource category...", "Новая категория материалов...")}
              value={newResourceCat}
              onChange={(e) => setNewResourceCat(e.target.value)}
            />
            <button type="submit" className={styles.primaryButton}>
              <Plus size={15} />
              {tr("Add category", "Добавить категорию")}
            </button>
          </form>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {settings.resourceCategories.map((cat) => (
              <span
                key={cat}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "7px 12px",
                  borderRadius: 9,
                  border: "1px solid #e8edf5",
                  background: "#f8fafd",
                  fontSize: 13,
                  fontWeight: 600,
                  color: "#172b4d",
                }}
              >
                {cat}
                <button
                  type="button"
                  onClick={() =>
                    handleRemoveCategory("resourceCategories", cat)
                  }
                  aria-label={`Remove ${cat}`}
                  style={{
                    border: 0,
                    background: "transparent",
                    color: "#94a3b8",
                    cursor: "pointer",
                    display: "inline-flex",
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </span>
            ))}
          </div>
        </section>
      )}

      {activeTab === "notifications" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>{tr("Notification Preferences", "Настройки уведомлений")}</h2>
              <p>{tr("Control automated reminders, escalations, and digest cadence", "Управление автонапоминаниями, эскалациями и частотой сводок")}</p>
            </div>
          </div>

          <div className={styles.listStack}>
            <div className={styles.listRow}>
              <div className={styles.personMeta}>
                <strong>{tr("Automatic 3-Day Deadline Reminders", "Автонапоминания за 3 дня до дедлайна")}</strong>
                <span>
                  {tr(
                    "Send reminder alerts automatically when deadlines enter the next 3 days.",
                    "Автоматически отправлять уведомления, когда до срока остаётся 3 дня.",
                  )}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoDeadlineReminders}
                className={`${styles.switchBtn} ${
                  settings.autoDeadlineReminders ? styles.switchBtnActive : ""
                }`}
                onClick={() => handleToggle("autoDeadlineReminders")}
              >
                <span className={styles.switchThumb} />
              </button>
            </div>

            <div className={styles.listRow}>
              <div className={styles.personMeta}>
                <strong>{tr("Escalate Overdue Assignments to Admin", "Эскалация просрочек администратору")}</strong>
                <span>
                  {tr(
                    "Flag overdue student submissions in the Admin notification center.",
                    "Отмечать просроченные задания студентов в центре уведомлений администратора.",
                  )}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.escalateOverdueTasks}
                className={`${styles.switchBtn} ${
                  settings.escalateOverdueTasks ? styles.switchBtnActive : ""
                }`}
                onClick={() => handleToggle("escalateOverdueTasks")}
              >
                <span className={styles.switchThumb} />
              </button>
            </div>

            <div className={styles.listRow}>
              <div className={styles.personMeta}>
                <strong>{tr("Notify Curators on New Submissions", "Уведомлять кураторов о новых сдачах")}</strong>
                <span>
                  {tr(
                    "Trigger curator notification whenever a student submits an assignment.",
                    "Отправлять уведомление куратору при каждой новой загрузке работы студентом.",
                  )}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.notifyOnSubmission}
                className={`${styles.switchBtn} ${
                  settings.notifyOnSubmission ? styles.switchBtnActive : ""
                }`}
                onClick={() => handleToggle("notifyOnSubmission")}
              >
                <span className={styles.switchThumb} />
              </button>
            </div>

            <div className={styles.listRow}>
              <div className={styles.personMeta}>
                <strong>{tr("Admin Digest Frequency", "Частота сводок администратора")}</strong>
                <span>{tr("Summary cadence for cohort readiness reports.", "Периодичность отчётов о готовности когорт.")}</span>
              </div>
              <select
                aria-label={tr("Digest frequency", "Частота сводок")}
                className={styles.selectInput}
                value={settings.digestFrequency}
                onChange={(e) =>
                  updateSettings({ digestFrequency: e.target.value })
                }
              >
                <option value="Daily">{tr("Daily", "Ежедневно")}</option>
                <option value="Weekly">{tr("Weekly", "Еженедельно")}</option>
                <option value="Real-time">{tr("Real-time", "В реальном времени")}</option>
              </select>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
