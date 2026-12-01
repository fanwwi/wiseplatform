"use client";

import { useState } from "react";
import { Save, Shield, Bell, CalendarDays, UserRound } from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

export default function AdminSettingsPage() {
  const { settings, updateSettings, showToast } = useAdmin();

  const [activeTab, setActiveTab] = useState("profile");
  const [form, setForm] = useState({
    adminName: settings.adminName,
    adminEmail: settings.adminEmail,
    adminRole: settings.adminRole,
    platformName: settings.platformName,
    defaultCycle: settings.defaultCycle,
    digestFrequency: settings.digestFrequency,
  });

  const [newCycleName, setNewCycleName] = useState("");
  const [newCycleDeadline, setNewCycleDeadline] = useState("2027-09-01");

  function handleSaveForm(e) {
    e.preventDefault();
    updateSettings(form);
  }

  function handleToggle(key) {
    updateSettings({ [key]: !settings[key] });
  }

  function handleToggleCycle(id) {
    const nextCycles = settings.cycles.map((c) =>
      c.id === id
        ? { ...c, status: c.status === "Active" ? "Closed" : "Active" }
        : c,
    );
    updateSettings({ cycles: nextCycles });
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
    showToast("Admissions cycle added");
  }

  const tabs = [
    { id: "profile", label: "Admin Profile", icon: UserRound },
    { id: "platform", label: "Platform Rules", icon: Shield },
    { id: "cycles", label: "Admissions Cycles", icon: CalendarDays },
    { id: "notifications", label: "Alert Rules", icon: Bell },
  ];

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            SYSTEM CONFIGURATION
          </div>
          <h1>Settings</h1>
          <p>
            Configure admin profile details, admissions cycles, and automation
            preferences.
          </p>
        </div>
      </section>

      {/* Tabs */}
      <div
        style={{
          display: "flex",
          gap: 8,
          marginBottom: 20,
          flexWrap: "wrap",
        }}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`${styles.filterPill} ${
                active ? styles.filterPillActive : ""
              }`}
              style={{
                background: active ? "#eaf2ff" : "#ffffff",
                border: "1px solid #e8edf5",
                padding: "9px 14px",
              }}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "profile" && (
        <form className={styles.panel} onSubmit={handleSaveForm}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Administrator Profile</h2>
              <p>
                Changes update your Sidebar and Header profile display across the
                Admin Panel.
              </p>
            </div>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.formField}>
              <label>Full Name</label>
              <input
                required
                value={form.adminName}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, adminName: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>Admin Email</label>
              <input
                type="email"
                required
                value={form.adminEmail}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, adminEmail: e.target.value }))
                }
              />
            </div>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.formField}>
              <label>Role Title</label>
              <input
                value={form.adminRole}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, adminRole: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>Platform Display Name</label>
              <input
                value={form.platformName}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, platformName: e.target.value }))
                }
              />
            </div>
          </div>

          <div className={styles.modalActions}>
            <button type="submit" className={styles.primaryButton}>
              <Save size={15} />
              Save profile
            </button>
          </div>
        </form>
      )}

      {activeTab === "platform" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Workflow &amp; Access Rules</h2>
              <p>Control how students and curators interact on WISE.</p>
            </div>
          </div>

          <div className={styles.listStack}>
            <div className={styles.listRow}>
              <div className={styles.personMeta}>
                <strong>Require Curator Approval for Goal Completion</strong>
                <span>
                  Students cannot mark major roadmap goals 100% complete without
                  curator sign-off.
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.requireCuratorApproval}
                className={`${styles.switchBtn} ${
                  settings.requireCuratorApproval ? styles.switchBtnActive : ""
                }`}
                onClick={() => handleToggle("requireCuratorApproval")}
              >
                <span className={styles.switchThumb} />
              </button>
            </div>

            <div className={styles.listRow}>
              <div className={styles.personMeta}>
                <strong>Allow Student Self-Archiving</strong>
                <span>
                  Permit students to archive their own profiles after admissions
                  cycle ends.
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.allowStudentSelfArchive}
                className={`${styles.switchBtn} ${
                  settings.allowStudentSelfArchive ? styles.switchBtnActive : ""
                }`}
                onClick={() => handleToggle("allowStudentSelfArchive")}
              >
                <span className={styles.switchThumb} />
              </button>
            </div>
          </div>
        </section>
      )}

      {activeTab === "cycles" && (
        <div className={styles.twoColGrid}>
          <section className={styles.panelFlush}>
            <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
              <div>
                <h2>Admissions Cycles</h2>
                <p>Toggle active or closed admissions cohorts</p>
              </div>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Cycle Name</th>
                    <th>Final Cutoff</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Action</th>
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
                        <span
                          className={`${styles.badge} ${
                            cyc.status === "Active"
                              ? styles.badgeSuccess
                              : styles.badgeMuted
                          }`}
                        >
                          {cyc.status}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className={styles.smallButton}
                          onClick={() => handleToggleCycle(cyc.id)}
                        >
                          {cyc.status === "Active" ? "Close" : "Reopen"}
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
                <h2>Add New Cycle</h2>
                <p>Open a new admissions cohort for enrollment</p>
              </div>
            </div>

            <div className={styles.formField}>
              <label>Cycle Label</label>
              <input
                required
                value={newCycleName}
                onChange={(e) => setNewCycleName(e.target.value)}
                placeholder="e.g. Fall 2028"
              />
            </div>

            <div className={styles.formField}>
              <label>Primary Application Cutoff</label>
              <input
                type="date"
                value={newCycleDeadline}
                onChange={(e) => setNewCycleDeadline(e.target.value)}
              />
            </div>

            <div className={styles.modalActions}>
              <button type="submit" className={styles.primaryButton}>
                Create cycle
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "notifications" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Automated Alert Preferences</h2>
              <p>Configure reminders and overdue escalations.</p>
            </div>
          </div>

          <div className={styles.listStack}>
            <div className={styles.listRow}>
              <div className={styles.personMeta}>
                <strong>Automatic 48-Hour Deadline Reminders</strong>
                <span>
                  Notify students and curators two days before any scheduled
                  deadline.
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
                <strong>Escalate Overdue Assignments to Admin</strong>
                <span>
                  Automatically flag overdue tasks in the Admin Notifications
                  feed.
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
                <strong>Admin Summary Digest Frequency</strong>
                <span>How often summary metrics are compiled for admins.</span>
              </div>
              <select
                aria-label="Digest frequency"
                className={styles.selectInput}
                value={settings.digestFrequency}
                onChange={(e) =>
                  updateSettings({ digestFrequency: e.target.value })
                }
              >
                <option value="Daily">Daily</option>
                <option value="Weekly">Weekly</option>
                <option value="Real-time">Real-time</option>
              </select>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
