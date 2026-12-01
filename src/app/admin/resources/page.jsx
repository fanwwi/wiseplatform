"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  Plus,
  Search,
  Pencil,
  Trash2,
  ExternalLink,
  Archive,
  FolderPlus,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";
import { ConfirmDialog, Modal, StatusBadge } from "../components/AdminUI";

const resourceTypes = ["PDF", "Video", "Article", "Link", "Guide"];

const emptyResource = {
  title: "",
  description: "",
  category: "Applications",
  type: "Guide",
  visibility: "Published",
  audienceType: "All Students",
  audienceTarget: "All Students",
  url: "https://",
};

export default function AdminResourcesPage() {
  const {
    resources,
    students,
    settings,
    addResource,
    updateResource,
    archiveResource,
    deleteResource,
    addResourceCategory,
  } = useAdmin();

  const [typeFilter, setTypeFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [visibilityFilter, setVisibilityFilter] = useState("All");
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [editTarget, setEditTarget] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [form, setForm] = useState(emptyResource);

  const filteredResources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources
      .filter((r) => Boolean(r.archived) === showArchived)
      .filter((res) => {
        const matchesType = typeFilter === "All" || res.type === typeFilter;
        const matchesCat =
          categoryFilter === "All" || res.category === categoryFilter;
        const matchesVis =
          visibilityFilter === "All" || res.visibility === visibilityFilter;
        const matchesSearch =
          !q ||
          res.title.toLowerCase().includes(q) ||
          res.category.toLowerCase().includes(q) ||
          res.audienceTarget.toLowerCase().includes(q);
        return matchesType && matchesCat && matchesVis && matchesSearch;
      });
  }, [
    resources,
    showArchived,
    typeFilter,
    categoryFilter,
    visibilityFilter,
    search,
  ]);

  function openCreate() {
    setForm({
      ...emptyResource,
      category: settings.resourceCategories[0] || "Applications",
    });
    setShowCreateModal(true);
  }

  function openEdit(res) {
    setForm({
      title: res.title,
      description: res.description || "",
      category: res.category,
      type: res.type,
      visibility: res.visibility,
      audienceType: res.audienceType || "All Students",
      audienceTarget: res.audienceTarget || "All Students",
      url: res.url || "https://",
    });
    setEditTarget(res);
  }

  function handleAudienceTypeChange(val) {
    const defaultTarget =
      val === "All Students"
        ? "All Students"
        : val === "Group"
          ? settings.groups[0]?.name || "US STEM Honors"
          : students.find((s) => s.status === "Active")?.name || "";
    setForm((p) => ({ ...p, audienceType: val, audienceTarget: defaultTarget }));
  }

  return (
    <div>
      <section className={styles.pageHeader}>
        <div>
          <div className={styles.eyebrow}>
            <span className={styles.eyebrowDot} />
            STUDY LIBRARY MANAGEMENT
          </div>
          <h1>Resources</h1>
          <p>
            Create, edit, categorize, archive, and target PDFs, videos,
            articles, links, and guides to individuals, groups, or all students.
          </p>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowCategoryModal(true)}
          >
            <FolderPlus size={15} />
            New Category
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            onClick={() => setShowArchived((p) => !p)}
          >
            <Archive size={15} />
            {showArchived ? "Active Resources" : "Archived"}
          </button>
          <button type="button" className={styles.primaryButton} onClick={openCreate}>
            <Plus size={16} />
            Add resource
          </button>
        </div>
      </section>

      <section className={styles.panelFlush}>
        <div className={styles.toolbar}>
          <div className={styles.filterGroup}>
            {["All", ...resourceTypes].map((t) => (
              <button
                key={t}
                type="button"
                className={`${styles.filterPill} ${
                  typeFilter === t ? styles.filterPillActive : ""
                }`}
                onClick={() => setTypeFilter(t)}
              >
                {t}
              </button>
            ))}
          </div>

          <div className={styles.controlsRight}>
            <select
              aria-label="Filter category"
              className={styles.selectInput}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="All">All categories</option>
              {settings.resourceCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter visibility"
              className={styles.selectInput}
              value={visibilityFilter}
              onChange={(e) => setVisibilityFilter(e.target.value)}
            >
              <option value="All">All visibility</option>
              <option value="Published">Published</option>
              <option value="Draft">Draft</option>
            </select>

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder="Search title, category, audience..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {filteredResources.length === 0 ? (
          <div className={styles.emptyState}>
            <BookOpen size={30} />
            <h3>No resources found</h3>
            <p>Adjust filters or publish a new study resource.</p>
          </div>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Visibility &amp; Audience</th>
                  <th>Date</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredResources.map((res) => (
                  <tr key={res.id}>
                    <td>
                      <div className={styles.personMeta}>
                        <strong>{res.title}</strong>
                        <span>{res.description}</span>
                      </div>
                    </td>
                    <td>{res.category}</td>
                    <td>
                      <span className={`${styles.badge} ${styles.badgeBlue}`}>
                        {res.type}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <StatusBadge value={res.archived ? "Archived" : res.visibility} />
                        <span className={`${styles.badge} ${styles.badgeMuted}`}>
                          {res.audienceType}: {res.audienceTarget}
                        </span>
                      </div>
                    </td>
                    <td>{res.date}</td>
                    <td>
                      <div className={styles.rowActions}>
                        <a
                          href={res.url}
                          target="_blank"
                          rel="noreferrer"
                          className={styles.iconActionBtn}
                          title="Open resource URL"
                        >
                          <ExternalLink size={14} />
                        </a>
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          title="Edit resource"
                          onClick={() => openEdit(res)}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className={styles.iconActionBtn}
                          title={res.archived ? "Restore resource" : "Archive resource"}
                          onClick={() => archiveResource(res.id, !res.archived)}
                        >
                          <Archive size={14} />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                          title="Delete resource"
                          onClick={() => setDeleteConfirm(res)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {(showCreateModal || editTarget) && (
        <Modal
          title={editTarget ? "Edit Resource" : "Create Study Resource"}
          subtitle="Select resource type, category, and target audience."
          onClose={() => {
            setShowCreateModal(false);
            setEditTarget(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!form.title.trim()) return;
              if (editTarget) {
                updateResource(editTarget.id, form);
                setEditTarget(null);
              } else {
                addResource(form);
                setShowCreateModal(false);
              }
            }}
          >
            <div className={styles.formField}>
              <label>Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) =>
                  setForm((p) => ({ ...p, title: e.target.value }))
                }
                placeholder="e.g. Chevening Scholarship Guide"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Category</label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, category: e.target.value }))
                  }
                >
                  {settings.resourceCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Resource Type</label>
                <select
                  value={form.type}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, type: e.target.value }))
                  }
                >
                  {resourceTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Visibility</label>
                <select
                  value={form.visibility}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, visibility: e.target.value }))
                  }
                >
                  <option value="Published">Published</option>
                  <option value="Draft">Draft</option>
                </select>
              </div>
              <div className={styles.formField}>
                <label>Audience Scope</label>
                <select
                  value={form.audienceType}
                  onChange={(e) => handleAudienceTypeChange(e.target.value)}
                >
                  <option value="All Students">All Students (Public)</option>
                  <option value="Group">Group</option>
                  <option value="Individual Student">Individual Student</option>
                </select>
              </div>
            </div>

            {form.audienceType !== "All Students" && (
              <div className={styles.formField}>
                <label>
                  Select{" "}
                  {form.audienceType === "Group" ? "Group" : "Individual Student"}
                </label>
                <select
                  value={form.audienceTarget}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, audienceTarget: e.target.value }))
                  }
                >
                  {form.audienceType === "Group"
                    ? settings.groups.map((g) => (
                        <option key={g.id} value={g.name}>
                          {g.name}
                        </option>
                      ))
                    : students
                        .filter((s) => s.status === "Active")
                        .map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                </select>
              </div>
            )}

            <div className={styles.formField}>
              <label>URL</label>
              <input
                type="url"
                value={form.url}
                onChange={(e) =>
                  setForm((p) => ({ ...p, url: e.target.value }))
                }
                placeholder="https://..."
              />
            </div>

            <div className={styles.formField}>
              <label>Description</label>
              <textarea
                value={form.description}
                onChange={(e) =>
                  setForm((p) => ({ ...p, description: e.target.value }))
                }
              />
            </div>

            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  setShowCreateModal(false);
                  setEditTarget(null);
                }}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                {editTarget ? "Save changes" : "Publish resource"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {showCategoryModal && (
        <Modal
          title="Add Resource Category"
          onClose={() => setShowCategoryModal(false)}
          maxWidth={400}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCategoryName.trim()) return;
              addResourceCategory(newCategoryName);
              setNewCategoryName("");
              setShowCategoryModal(false);
            }}
          >
            <div className={styles.formField}>
              <label>Category Name *</label>
              <input
                required
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="e.g. Visa & Immigration"
              />
            </div>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => setShowCategoryModal(false)}
              >
                Cancel
              </button>
              <button type="submit" className={styles.primaryButton}>
                Add Category
              </button>
            </div>
          </form>
        </Modal>
      )}

      {deleteConfirm && (
        <ConfirmDialog
          title="Delete Resource?"
          message={`Are you sure you want to remove "${deleteConfirm.title}" from the resource library?`}
          confirmLabel="Delete"
          danger
          onCancel={() => setDeleteConfirm(null)}
          onConfirm={() => {
            deleteResource(deleteConfirm.id);
            setDeleteConfirm(null);
          }}
        />
      )}
    </div>
  );
}
