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

const settingsTabs = [
  { id: "profile", label: "Admin Profile", icon: UserRound },
  { id: "cycles", label: "Admission Cycles", icon: CalendarDays },
  { id: "groups", label: "Groups", icon: Users },
  { id: "assignmentCategories", label: "Assignment Categories", icon: ClipboardList },
  { id: "resourceCategories", label: "Resource Categories", icon: BookOpen },
  { id: "notifications", label: "Notification Preferences", icon: Bell },
];

export default function AdminSettingsPage() {
  const { settings, updateSettings, showToast } = useAdmin();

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
      showToast("Category already exists", "warning");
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
            PLATFORM CONFIGURATION
          </div>
          <h1>Settings</h1>
          <p>
            Configure admin profile, admission cycles, student groups,
            categories, and notification preferences.
          </p>
        </div>
      </section>

      <div className={styles.tabsBar} role="tablist" aria-label="Settings tabs">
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
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "profile" && (
        <form className={styles.panel} onSubmit={handleSaveProfile}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Admin Profile</h2>
              <p>
                Updates reflect immediately in the Admin Sidebar and Header.
              </p>
            </div>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.formField}>
              <label>Full Name</label>
              <input
                required
                value={profileForm.adminName}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, adminName: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>Email</label>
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
              <label>Role Title</label>
              <input
                value={profileForm.adminRole}
                onChange={(e) =>
                  setProfileForm((p) => ({ ...p, adminRole: e.target.value }))
                }
              />
            </div>
            <div className={styles.formField}>
              <label>Platform Display Name</label>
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
              Save profile
            </button>
          </div>
        </form>
      )}

      {activeTab === "cycles" && (
        <div className={styles.twoColGrid}>
          <section className={styles.panelFlush}>
            <div className={styles.panelHeader} style={{ padding: "20px 22px 0" }}>
              <div>
                <h2>Admission Cycles</h2>
                <p>Manage active and closed application terms</p>
              </div>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Cycle</th>
                    <th>Deadline</th>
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
                        <StatusBadge value={cyc.status} />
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
                <h2>Add Admission Cycle</h2>
                <p>Open a new admissions cohort</p>
              </div>
            </div>
            <div className={styles.formField}>
              <label>Cycle Name</label>
              <input
                required
                value={newCycleName}
                onChange={(e) => setNewCycleName(e.target.value)}
                placeholder="e.g. Fall 2028"
              />
            </div>
            <div className={styles.formField}>
              <label>Primary Cutoff Date</label>
              <input
                type="date"
                value={newCycleDeadline}
                onChange={(e) => setNewCycleDeadline(e.target.value)}
              />
            </div>
            <div className={styles.modalActions}>
              <button type="submit" className={styles.primaryButton}>
                <Plus size={15} />
                Create cycle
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
                <h2>Student Groups</h2>
                <p>Cohorts used for targeted resources and notifications</p>
              </div>
            </div>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Group Name</th>
                    <th>Description</th>
                    <th style={{ textAlign: "right" }}>Remove</th>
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
                          aria-label={`Remove ${grp.name}`}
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
                <h2>Create Student Group</h2>
                <p>Organize students by track or preparation focus</p>
              </div>
            </div>
            <div className={styles.formField}>
              <label>Group Name *</label>
              <input
                required
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="e.g. Ivy League Early Action"
              />
            </div>
            <div className={styles.formField}>
              <label>Description</label>
              <input
                value={newGroupDesc}
                onChange={(e) => setNewGroupDesc(e.target.value)}
                placeholder="Short summary..."
              />
            </div>
            <div className={styles.modalActions}>
              <button type="submit" className={styles.primaryButton}>
                <Plus size={15} />
                Add group
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === "assignmentCategories" && (
        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2>Assignment Categories</h2>
              <p>Categories available when creating or filtering assignments</p>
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
            style={{ display: "flex", gap: 10, marginBottom: 18 }}
          >
            <input
              style={{
                flex: 1,
                height: 40,
                padding: "0 12px",
                border: "1px solid #e8edf5",
                borderRadius: 9,
                fontSize: 13,
              }}
              placeholder="New assignment category..."
              value={newAssignCat}
              onChange={(e) => setNewAssignCat(e.target.value)}
            />
            <button type="submit" className={styles.primaryButton}>
              <Plus size={15} />
              Add category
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
              <h2>Resource Categories</h2>
              <p>Categories available in the Resources library</p>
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
            style={{ display: "flex", gap: 10, marginBottom: 18 }}
          >
            <input
              style={{
                flex: 1,
                height: 40,
                padding: "0 12px",
                border: "1px solid #e8edf5",
                borderRadius: 9,
                fontSize: 13,
              }}
              placeholder="New resource category..."
              value={newResourceCat}
              onChange={(e) => setNewResourceCat(e.target.value)}
            />
            <button type="submit" className={styles.primaryButton}>
              <Plus size={15} />
              Add category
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
              <h2>Notification Preferences</h2>
              <p>Control automated reminders, escalations, and digest cadence</p>
            </div>
          </div>

          <div className={styles.listStack}>
            <div className={styles.listRow}>
              <div className={styles.personMeta}>
                <strong>Automatic 3-Day Deadline Reminders</strong>
                <span>
                  Send reminder alerts automatically when deadlines enter the
                  next 3 days.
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
                  Flag overdue student submissions in the Admin notification
                  center.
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
                <strong>Notify Curators on New Submissions</strong>
                <span>
                  Trigger curator notification whenever a student submits an
                  assignment.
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
                <strong>Admin Digest Frequency</strong>
                <span>Summary cadence for cohort readiness reports.</span>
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
