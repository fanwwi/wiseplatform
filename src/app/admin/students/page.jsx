"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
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
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";

const emptyStudentForm = {
  name: "",
  email: "",
  phone: "",
  country: "Kyrgyzstan",
  targetCountry: "United States",
  major: "",
  cycle: "Fall 2027",
  group: "US STEM Honors",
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
    settings,
    metrics,
    addStudent,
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
  const [assignModalStudent, setAssignModalStudent] = useState(null);
  const [selectedCuratorId, setSelectedCuratorId] = useState("");
  const [archiveConfirm, setArchiveConfirm] = useState(null);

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

  function handleAssignSubmit(e) {
    e.preventDefault();
    if (!assignModalStudent) return;
    assignCuratorToStudent(assignModalStudent.id, selectedCuratorId);
    setAssignModalStudent(null);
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
            Manage enrolled applicants, open 360° student profiles, assign
            curators, and track progress.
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
                  <th>Academic &amp; Target</th>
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
                        <Link
                          href={`/admin/students/${student.id}`}
                          className={styles.personCell}
                          style={{ textDecoration: "none" }}
                        >
                          <div className={styles.avatarSm}>
                            {student.initials}
                          </div>
                          <div className={styles.personMeta}>
                            <strong>{student.name}</strong>
                            <span>{student.email}</span>
                          </div>
                        </Link>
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
                          <button
                            type="button"
                            onClick={() => {
                              setAssignModalStudent(student);
                              setSelectedCuratorId(student.curatorId || "");
                            }}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              fontWeight: 600,
                              color: "#172b4d",
                              background: "transparent",
                              border: 0,
                              cursor: "pointer",
                            }}
                          >
                            <UserCheck size={14} color="#1769ea" />
                            {curatorName}
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.smallButton}
                            onClick={() => {
                              setAssignModalStudent(student);
                              setSelectedCuratorId(curators[0]?.id || "");
                            }}
                          >
                            Assign curator
                          </button>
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
                        <StatusBadge value={student.status} />
                      </td>
                      <td>
                        <div className={styles.rowActions}>
                          <Link
                            href={`/admin/students/${student.id}`}
                            className={styles.smallButton}
                          >
                            <Eye size={13} />
                            Profile
                          </Link>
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
                            onClick={() => setArchiveConfirm(student)}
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

      {showAddModal && (
        <Modal
          title="Add New Student"
          subtitle="Create a student profile and enroll in an admissions cycle."
          onClose={() => setShowAddModal(false)}
        >
          <form onSubmit={handleAddSubmit}>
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
                  {settings.cycles.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Group</label>
                <select
                  value={form.group}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, group: e.target.value }))
                  }
                >
                  {settings.groups.map((g) => (
                    <option key={g.id} value={g.name}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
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
                {curators
                  .filter((c) => c.status === "Active")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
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
        </Modal>
      )}

      {assignModalStudent && (
        <Modal
          title="Assign Curator"
          subtitle={`Choose a curator for ${assignModalStudent.name}`}
          onClose={() => setAssignModalStudent(null)}
          maxWidth={440}
        >
          <form onSubmit={handleAssignSubmit}>
            <div className={styles.formField}>
              <label>Curator</label>
              <select
                value={selectedCuratorId}
                onChange={(e) => setSelectedCuratorId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {curators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.status})
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setAssignModalStudent(null)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Save assignment
              </button>
            </div>
          </form>
        </Modal>
      )}

      {archiveConfirm && (
        <ConfirmDialog
          title={
            archiveConfirm.status === "Active"
              ? "Archive Student?"
              : "Restore Student?"
          }
          message={
            archiveConfirm.status === "Active"
              ? `Archiving ${archiveConfirm.name} will move their profile out of active cohorts while preserving all records.`
              : `Restoring ${archiveConfirm.name} will return them to active cohorts.`
          }
          confirmLabel={
            archiveConfirm.status === "Active" ? "Archive" : "Restore"
          }
          danger={archiveConfirm.status === "Active"}
          onCancel={() => setArchiveConfirm(null)}
          onConfirm={() => {
            toggleStudentStatus(archiveConfirm.id);
            setArchiveConfirm(null);
          }}
        />
      )}
    </div>
  );
}
