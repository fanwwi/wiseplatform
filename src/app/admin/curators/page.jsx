"use client";

import { useMemo, useState } from "react";
import {
  UserCheck,
  Users,
  Clock3,
  Plus,
  Search,
  Mail,
  Globe2,
  Star,
  X,
  UserPlus,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

const emptyCuratorForm = {
  name: "",
  email: "",
  specialization: "",
  region: "USA & Canada",
  capacity: 8,
  status: "Active",
};

export default function AdminCuratorsPage() {
  const {
    curators,
    students,
    assignments,
    addCurator,
    updateCurator,
    assignCuratorToStudent,
  } = useAdmin();

  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState(emptyCuratorForm);
  const [manageCurator, setManageCurator] = useState(null);
  const [studentToAssign, setStudentToAssign] = useState("");

  const filteredCurators = useMemo(() => {
    const q = search.trim().toLowerCase();
    return curators.filter((cur) => {
      const matchesStatus =
        statusFilter === "All" || cur.status === statusFilter;
      const matchesSearch =
        !q ||
        cur.name.toLowerCase().includes(q) ||
        cur.specialization.toLowerCase().includes(q) ||
        cur.region.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [curators, statusFilter, search]);

  const activeCuratorsCount = curators.filter(
    (c) => c.status === "Active",
  ).length;
  const totalAssignedStudents = students.filter(
    (s) => s.status === "Active" && s.curatorId,
  ).length;
  const unassignedStudents = students.filter(
    (s) => s.status === "Active" && !s.curatorId,
  );

  function handleAddSubmit(e) {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim()) return;
    addCurator(form);
    setForm(emptyCuratorForm);
    setShowAddModal(false);
  }

  function handleAssignStudent() {
    if (!manageCurator || !studentToAssign) return;
    assignCuratorToStudent(studentToAssign, manageCurator.id);
    setStudentToAssign("");
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            MENTORSHIP TEAM
          </div>
          <h1>Curators</h1>
          <p>
            Track curator workload, regional specializations, and student
            capacity.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={16} />
            Add curator
          </button>
        </div>
      </section>

      <section className={styles.statsGrid3}>
        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.purple}`}>
            <UserCheck size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Total Curators</span>
            <strong>{curators.length}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.success}`}>
            <Users size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Active Curators</span>
            <strong>{activeCuratorsCount}</strong>
          </div>
        </div>

        <div className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.primary}`}>
            <Clock3 size={20} />
          </div>
          <div className={styles.statInfo}>
            <span>Assigned Active Students</span>
            <strong>{totalAssignedStudents}</strong>
          </div>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section className={styles.panelFlush} style={{ marginBottom: 20 }}>
        <div className={styles.toolbar} style={{ borderBottom: 0 }}>
          <div className={styles.filterGroup}>
            {["All", "Active", "On Leave"].map((tab) => (
              <button
                key={tab}
                type="button"
                className={`${styles.filterPill} ${
                  statusFilter === tab ? styles.filterPillActive : ""
                }`}
                onClick={() => setStatusFilter(tab)}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className={styles.searchInputWrap}>
            <Search size={15} />
            <input
              type="text"
              placeholder="Search curator, specialization..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </section>

      {/* Curator Cards */}
      {filteredCurators.length === 0 ? (
        <section className={styles.panel}>
          <div className={styles.emptyState}>
            <UserCheck size={30} />
            <h3>No curators found</h3>
            <p>Adjust your search or status filter.</p>
          </div>
        </section>
      ) : (
        <section className={styles.cardsGrid3}>
          {filteredCurators.map((curator) => {
            const assigned = students.filter(
              (s) => s.curatorId === curator.id && s.status === "Active",
            );
            const pendingReviews = assignments.filter(
              (a) =>
                a.curatorId === curator.id &&
                (a.status === "Pending Review" || a.status === "Overdue"),
            ).length;
            const loadPercent = Math.min(
              100,
              Math.round((assigned.length / (curator.capacity || 1)) * 100),
            );

            return (
              <article className={styles.cardBox} key={curator.id}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div className={styles.personCell}>
                    <div
                      className={styles.avatarSm}
                      style={{ width: 42, height: 42, fontSize: 14 }}
                    >
                      {curator.initials}
                    </div>
                    <div className={styles.personMeta}>
                      <strong>{curator.name}</strong>
                      <span>{curator.specialization}</span>
                    </div>
                  </div>

                  <span
                    className={`${styles.badge} ${
                      curator.status === "Active"
                        ? styles.badgeSuccess
                        : styles.badgeWarning
                    }`}
                  >
                    {curator.status}
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    fontSize: 12.5,
                    color: "#64748b",
                  }}
                >
                  <span
                    style={{ display: "flex", alignItems: "center", gap: 7 }}
                  >
                    <Mail size={14} /> {curator.email}
                  </span>
                  <span
                    style={{ display: "flex", alignItems: "center", gap: 7 }}
                  >
                    <Globe2 size={14} /> {curator.region}
                  </span>
                  <span
                    style={{ display: "flex", alignItems: "center", gap: 7 }}
                  >
                    <Star size={14} color="#e59a24" /> Rating {curator.rating} ·{" "}
                    {pendingReviews} pending reviews
                  </span>
                </div>

                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ color: "#7d8ba0" }}>Student workload</span>
                    <strong style={{ color: "#172b4d" }}>
                      {assigned.length} / {curator.capacity} students
                    </strong>
                  </div>
                  <div className={styles.progressMiniTrack}>
                    <div
                      className={styles.progressMiniFill}
                      style={{
                        width: `${loadPercent}%`,
                        background: loadPercent > 85 ? "#dc9227" : "#1769ea",
                      }}
                    />
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    paddingTop: 6,
                    borderTop: "1px solid #f0f3f8",
                  }}
                >
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    style={{ height: 34, fontSize: 12 }}
                    onClick={() =>
                      updateCurator(curator.id, {
                        status:
                          curator.status === "Active" ? "On Leave" : "Active",
                      })
                    }
                  >
                    {curator.status === "Active"
                      ? "Set On Leave"
                      : "Set Active"}
                  </button>

                  <button
                    type="button"
                    className={styles.primaryButton}
                    style={{ height: 34, fontSize: 12 }}
                    onClick={() => {
                      setManageCurator(curator);
                      setStudentToAssign(unassignedStudents[0]?.id || "");
                    }}
                  >
                    Manage roster
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Add Curator Modal */}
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
                <h2>Add New Curator</h2>
                <p>Onboard a mentor to the WISE curation team.</p>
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
                  placeholder="e.g. Laura White"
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
                  placeholder="curator@wise.edu"
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>Specialization</label>
              <input
                value={form.specialization}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    specialization: e.target.value,
                  }))
                }
                placeholder="e.g. US Liberal Arts & Scholarships"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Target Region</label>
                <input
                  value={form.region}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, region: e.target.value }))
                  }
                />
              </div>
              <div className={styles.formField}>
                <label>Max Student Capacity</label>
                <input
                  type="number"
                  min="1"
                  max="30"
                  value={form.capacity}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, capacity: e.target.value }))
                  }
                />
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
                Add curator
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manage Roster Modal */}
      {manageCurator && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setManageCurator(null);
          }}
        >
          <div className={styles.modal}>
            <div className={styles.modalHeader}>
              <div>
                <h2>{manageCurator.name} — Roster</h2>
                <p>Assigned active students and quick assignment</p>
              </div>
              <button
                type="button"
                className={styles.modalClose}
                onClick={() => setManageCurator(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className={styles.listStack} style={{ marginBottom: 18 }}>
              {students.filter(
                (s) => s.curatorId === manageCurator.id && s.status === "Active",
              ).length === 0 ? (
                <p style={{ fontSize: 13, color: "#7d8ba0" }}>
                  No active students assigned yet.
                </p>
              ) : (
                students
                  .filter(
                    (s) =>
                      s.curatorId === manageCurator.id && s.status === "Active",
                  )
                  .map((stu) => (
                    <div className={styles.listRow} key={stu.id}>
                      <div className={styles.personCell}>
                        <div className={styles.avatarSm}>{stu.initials}</div>
                        <div className={styles.personMeta}>
                          <strong>{stu.name}</strong>
                          <span>
                            {stu.major} · {stu.progress}% progress
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => assignCuratorToStudent(stu.id, "")}
                      >
                        Unassign
                      </button>
                    </div>
                  ))
              )}
            </div>

            <div
              style={{
                paddingTop: 14,
                borderTop: "1px solid #e8edf5",
                display: "flex",
                gap: 8,
              }}
            >
              <select
                className={styles.selectInput}
                style={{ flex: 1 }}
                value={studentToAssign}
                onChange={(e) => setStudentToAssign(e.target.value)}
              >
                <option value="">Select unassigned student...</option>
                {unassignedStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.major})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={!studentToAssign}
                onClick={handleAssignStudent}
              >
                <UserPlus size={15} />
                Assign
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
