"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Users,
  CheckCircle2,
  Archive,
  ShieldAlert,
  Search,
  Plus,
  Eye,
  UserCheck,
  RotateCcw,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

const emptyStudentForm = {
  name: "",
  email: "",
  country: "Kyrgyzstan",
  targetCountry: "United States",
  major: "",
  cycle: "Fall 2027",
  curatorId: "",
  progress: 15,
};

export default function AdminStudentsPage() {
  return (
    <Suspense fallback={null}>
      <AdminStudentsContent />
    </Suspense>
  );
}

function AdminStudentsContent() {
  const searchParams = useSearchParams();
  const statusParam = searchParams.get("status");
  const curatorParam = searchParams.get("curator");
  const {
    students,
    curators,
    assignments,
    goals,
    metrics,
    addStudent,
    updateStudent,
    assignCuratorToStudent,
    toggleStudentStatus,
  } = useAdmin();

  const [statusFilter, setStatusFilter] = useState(
    statusParam === "Active" || statusParam === "Archived"
      ? statusParam
      : "All",
  );
  const [curatorFilter, setCuratorFilter] = useState(
    curatorParam === "unassigned" ? "unassigned" : "all",
  );
  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState(emptyStudentForm);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [editCuratorId, setEditCuratorId] = useState("");
  const [editProgress, setEditProgress] = useState(0);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((student) => {
      const matchesStatus =
        statusFilter === "All" || student.status === statusFilter;
      const matchesCurator =
        curatorFilter === "all"
          ? true
          : curatorFilter === "unassigned"
            ? !student.curatorId
            : student.curatorId === curatorFilter;
      const matchesSearch =
        !q ||
        student.name.toLowerCase().includes(q) ||
        student.email.toLowerCase().includes(q) ||
        student.major.toLowerCase().includes(q) ||
        student.targetCountry.toLowerCase().includes(q);

      return matchesStatus && matchesCurator && matchesSearch;
    });
  }, [students, statusFilter, curatorFilter, search]);

  function handleAddSubmit(e) {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) return;
    addStudent(form);
    setForm(emptyStudentForm);
    setShowAddModal(false);
  }

  function openStudentDetail(student) {
    setSelectedStudent(student);
    setEditCuratorId(student.curatorId || "");
    setEditProgress(student.progress);
  }

  function handleSaveStudentDetail(e) {
    e.preventDefault();
    if (!selectedStudent) return;
    if (editCuratorId !== (selectedStudent.curatorId || "")) {
      assignCuratorToStudent(selectedStudent.id, editCuratorId);
    }
    updateStudent(selectedStudent.id, { progress: Number(editProgress) });
    setSelectedStudent(null);
  }

  const getCuratorName = (curatorId) =>
    curators.find((c) => c.id === curatorId)?.name || null;

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            STUDENT DIRECTORY
          </div>
          <h1>Students</h1>
          <p>
            Manage enrolled applicants, curator assignments, progress, and
            archiving.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={16} />
            Add student
          </button>
        </div>
      </section>

      {/* Summary Stats */}
      <section className={styles.statsGrid4}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Total Students</span>
            <strong>{metrics.totalStudents}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <CheckCircle2 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Active Students</span>
            <strong>{metrics.activeStudentsCount}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.neutral}`}>
            <Archive size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Archived Students</span>
            <strong>{metrics.archivedStudentsCount}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.warning}`}>
            <ShieldAlert size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Without Curator</span>
            <strong>{metrics.studentsWithoutCuratorCount}</strong>
          </div>
        </div>
      </section>

      {/* Table Panel */}
      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", "Active", "Archived"].map((tab) => {
              const count =
                tab === "All"
                  ? students.length
                  : students.filter((s) => s.status === tab).length;
              return (
                <button
                  key={tab}
                  type="button"
                  className={`${styles.filterPill} ${
                    statusFilter === tab ? styles.filterPillActive : ""
                  }`}
                  onClick={() => setStatusFilter(tab)}
                >
                  {tab}
                  <span className={styles.filterCount}>{count}</span>
                </button>
              );
            })}
          </div>

          <div className={styles.controlsRight}>
            <select
              aria-label="Filter by curator"
              className={styles.selectInput}
              value={curatorFilter}
              onChange={(e) => setCuratorFilter(e.target.value)}
            >
              <option value="all">All curators</option>
              <option value="unassigned">Without curator</option>
              {curators.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder="Search student, major..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <div className={styles.emptyState}>
            <Users size={30} />
            <h3>No students match your filters</h3>
            <p>Try clearing the search query or switching status filters.</p>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => {
                setStatusFilter("All");
                setCuratorFilter("all");
                setSearch("");
              }}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Target &amp; Major</th>
                  <th>Curator</th>
                  <th>Progress</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((student) => {
                  const curatorName = getCuratorName(student.curatorId);
                  return (
                    <tr key={student.id}>
                      <td>
                        <div className={styles.personCell}>
                          <div className={styles.avatarSm}>
                            {student.initials}
                          </div>
                          <div className={styles.personMeta}>
                            <strong>{student.name}</strong>
                            <span>{student.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className={styles.personMeta}>
                          <strong>{student.major}</strong>
                          <span>
                            {student.targetCountry} · {student.cycle}
                          </span>
                        </div>
                      </td>
                      <td>
                        {curatorName ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              fontWeight: 600,
                              color: "#172b4d",
                            }}
                          >
                            <UserCheck size={14} color="#1769ea" />
                            {curatorName}
                          </span>
                        ) : (
                          <span
                            className={`${styles.badge} ${styles.badgeWarning}`}
                          >
                            Unassigned
                          </span>
                        )}
                      </td>
                      <td>
                        <div className={styles.progressMiniWrap}>
                          <div className={styles.progressMiniTrack}>
                            <div
                              className={styles.progressMiniFill}
                              style={{ width: `${student.progress}%` }}
                            />
                          </div>
                          <span className={styles.progressMiniLabel}>
                            {student.progress}%
                          </span>
                        </div>
                      </td>
                      <td>
                        <span
                          className={`${styles.badge} ${
                            student.status === "Active"
                              ? styles.badgeSuccess
                              : styles.badgeMuted
                          }`}
                        >
                          {student.status}
                        </span>
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title="View & edit student"
                            aria-label={`View ${student.name}`}
                            onClick={() => openStudentDetail(student)}
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            type="button"
                            className={styles.iconActionBtn}
                            title={
                              student.status === "Active"
                                ? "Archive student"
                                : "Restore student"
                            }
                            aria-label={
                              student.status === "Active"
                                ? `Archive ${student.name}`
                                : `Restore ${student.name}`
                            }
                            onClick={() => toggleStudentStatus(student.id)}
                          >
                            {student.status === "Active" ? (
                              <Archive size={15} />
                            ) : (
                              <RotateCcw size={15} />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add Student Modal */}
      {showAddModal && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAddModal(false);
          }}
        >
          <form className={styles.modal} onSubmit={handleAddSubmit}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Add New Student</h2>
                <p>Create a student profile and optionally assign a curator.</p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setShowAddModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Full Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="e.g. Timur Bekov"
                />
              </div>
              <div className={styles.formField}>
                <label>Email *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="student@wise.edu"
                />
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Intended Major</label>
                <input
                  value={form.major}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, major: e.target.value }))
                  }
                  placeholder="e.g. Computer Science"
                />
              </div>
              <div className={styles.formField}>
                <label>Target Country</label>
                <select
                  value={form.targetCountry}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      targetCountry: e.target.value,
                    }))
                  }
                >
                  <option value="United States">United States</option>
                  <option value="United Kingdom">United Kingdom</option>
                  <option value="Canada">Canada</option>
                  <option value="Singapore">Singapore</option>
                  <option value="Germany">Germany</option>
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Admissions Cycle</label>
                <select
                  value={form.cycle}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, cycle: e.target.value }))
                  }
                >
                  <option value="Fall 2027">Fall 2027</option>
                  <option value="Spring 2027">Spring 2027</option>
                </select>
              </div>
              <div className={styles.formField}>
                <label>Assign Curator</label>
                <select
                  value={form.curatorId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, curatorId: e.target.value }))
                  }
                >
                  <option value="">Leave unassigned</option>
                  {curators.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowAddModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                <Plus size={16} />
                Create student
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Student Detail / Manage Modal */}
      {selectedStudent && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedStudent(null);
          }}
        >
          <form className={styles.modal} onSubmit={handleSaveStudentDetail}>
            <div className={styles.modalHeader}>
              <div>
                <h2>{selectedStudent.name}</h2>
                <p>
                  {selectedStudent.email} · {selectedStudent.targetCountry} (
                  {selectedStudent.cycle})
                </p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setSelectedStudent(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 10,
                padding: 14,
                borderRadius: 11,
                background: "#f7faff",
                border: "1px solid #e8edf5",
                marginBottom: 16,
                fontSize: 12.5,
              }}
            >
              <div>
                <span style={{ color: "#7d8ba0" }}>Assignments tracked</span>
                <div style={{ fontWeight: 700, color: "#172b4d", marginTop: 2 }}>
                  {
                    assignments.filter(
                      (a) => a.studentId === selectedStudent.id,
                    ).length
                  }
                </div>
              </div>
              <div>
                <span style={{ color: "#7d8ba0" }}>Active Goals</span>
                <div style={{ fontWeight: 700, color: "#172b4d", marginTop: 2 }}>
                  {goals.filter((g) => g.studentId === selectedStudent.id).length}
                </div>
              </div>
            </div>

            <div className={styles.formField}>
              <label>Assigned Curator</label>
              <select
                value={editCuratorId}
                onChange={(e) => setEditCuratorId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {curators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.specialization})
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.formField}>
              <label>Overall Progress ({editProgress}%)</label>
              <input
                type="range"
                min="0"
                max="100"
                value={editProgress}
                onChange={(e) => setEditProgress(e.target.value)}
                style={{ minHeight: "auto", padding: 0 }}
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setSelectedStudent(null)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
