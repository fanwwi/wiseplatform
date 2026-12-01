"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  ExternalLink,
  Plus,
  Search,
  Star,
  Trash2,
  Eye,
  EyeOff,
  X,
} from "lucide-react";

import styles from "../Admin.module.css";
import { useAdmin } from "../context/AdminContext";

const categories = [
  { id: "all", label: "All resources" },
  { id: "applications", label: "Applications" },
  { id: "tests", label: "Tests & exams" },
  { id: "essays", label: "Essays" },
  { id: "financial", label: "Financial aid" },
  { id: "guides", label: "Guides" },
];

const emptyResource = {
  title: "",
  description: "",
  category: "applications",
  type: "Platform Guide",
  url: "https://",
  status: "Published",
  featured: false,
};

export default function AdminResourcesPage() {
  const { resources, addResource, updateResource, deleteResource } = useAdmin();

  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [form, setForm] = useState(emptyResource);

  const filteredResources = useMemo(() => {
    const q = search.trim().toLowerCase();
    return resources.filter((res) => {
      const matchesCat =
        categoryFilter === "all" || res.category === categoryFilter;
      const matchesStatus =
        statusFilter === "All" || res.status === statusFilter;
      const matchesSearch =
        !q ||
        res.title.toLowerCase().includes(q) ||
        res.description.toLowerCase().includes(q) ||
        res.type.toLowerCase().includes(q);
      return matchesCat && matchesStatus && matchesSearch;
    });
  }, [resources, categoryFilter, statusFilter, search]);

  function handleAdd(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    addResource(form);
    setForm(emptyResource);
    setShowAddModal(false);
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
            Publish, organize, and curate study guides, official test portals,
            and financial aid resources.
          </p>
        </div>

        <button
          type="button"
          className={styles.primaryButton}
          onClick={() => setShowAddModal(true)}
        >
          <Plus size={16} />
          Add resource
        </button>
      </section>

      <section className={styles.panelFlush} style={{ marginBottom: 20 }}>
        <div className={styles.toolbar} style={{ borderBottom: 0 }}>
          <div className={styles.filterGroup}>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`${styles.filterPill} ${
                  categoryFilter === cat.id ? styles.filterPillActive : ""
                }`}
                onClick={() => setCategoryFilter(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className={styles.controlsRight}>
            <select
              aria-label="Filter visibility"
              className={styles.selectInput}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">All statuses</option>
              <option value="Published">Published</option>
              <option value="Draft">Draft</option>
            </select>

            <div className={styles.searchInputWrap}>
              <Search size={15} />
              <input
                type="text"
                placeholder="Search resources..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>
      </section>

      {filteredResources.length === 0 ? (
        <section className={styles.panel}>
          <div className={styles.emptyState}>
            <BookOpen size={30} />
            <h3>No resources match your filters</h3>
            <p>Try a different category or add a new study material.</p>
          </div>
        </section>
      ) : (
        <section className={styles.cardsGrid3}>
          {filteredResources.map((res) => (
            <article className={styles.cardBox} key={res.id}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <span className={`${styles.badge} ${styles.badgeBlue}`}>
                  {res.type}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  {res.featured && (
                    <span className={`${styles.badge} ${styles.badgePurple}`}>
                      Featured
                    </span>
                  )}
                  <span
                    className={`${styles.badge} ${
                      res.status === "Published"
                        ? styles.badgeSuccess
                        : styles.badgeMuted
                    }`}
                  >
                    {res.status}
                  </span>
                </div>
              </div>

              <div>
                <h3
                  style={{
                    margin: "0 0 6px",
                    color: "#172b4d",
                    fontSize: 16,
                  }}
                >
                  {res.title}
                </h3>
                <p
                  style={{
                    margin: 0,
                    color: "#64748b",
                    fontSize: 13,
                    lineHeight: 1.55,
                  }}
                >
                  {res.description}
                </p>
              </div>

              <div
                style={{
                  fontSize: 12,
                  color: "#94a3b8",
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <span>{res.views} student views</span>
                <span>Updated {res.updatedAt}</span>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  paddingTop: 10,
                  borderTop: "1px solid #f0f3f8",
                }}
              >
                <a
                  href={res.url}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.smallButton}
                >
                  Open link <ExternalLink size={12} />
                </a>

                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className={styles.iconActionBtn}
                    title={
                      res.featured ? "Remove featured" : "Mark as featured"
                    }
                    onClick={() =>
                      updateResource(res.id, { featured: !res.featured })
                    }
                  >
                    <Star
                      size={14}
                      fill={res.featured ? "#1769ea" : "none"}
                      color={res.featured ? "#1769ea" : "currentColor"}
                    />
                  </button>
                  <button
                    type="button"
                    className={styles.iconActionBtn}
                    title={
                      res.status === "Published" ? "Move to draft" : "Publish"
                    }
                    onClick={() =>
                      updateResource(res.id, {
                        status:
                          res.status === "Published" ? "Draft" : "Published",
                      })
                    }
                  >
                    {res.status === "Published" ? (
                      <EyeOff size={14} />
                    ) : (
                      <Eye size={14} />
                    )}
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconActionBtn} ${styles.iconActionDanger}`}
                    title="Delete resource"
                    onClick={() => deleteResource(res.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}

      {showAddModal && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAddModal(false);
          }}
        >
          <form className={styles.modal} onSubmit={handleAdd}>
            <div className={styles.modalHeader}>
              <div>
                <h2>Add Study Resource</h2>
                <p>Share a curated guide or portal with WISE students.</p>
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

            <div className={styles.formField}>
              <label>Resource Title *</label>
              <input
                required
                value={form.title}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="e.g. UCAS Personal Statement Checklist"
              />
            </div>

            <div className={styles.formGrid}>
              <div className={styles.formField}>
                <label>Category</label>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value }))
                  }
                >
                  {categories
                    .filter((c) => c.id !== "all")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                </select>
              </div>
              <div className={styles.formField}>
                <label>Resource Type</label>
                <input
                  value={form.type}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, type: e.target.value }))
                  }
                  placeholder="e.g. PDF Guide, Portal"
                />
              </div>
            </div>

            <div className={styles.formField}>
              <label>Resource URL</label>
              <input
                type="url"
                value={form.url}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, url: e.target.value }))
                }
                placeholder="https://..."
              />
            </div>

            <div className={styles.formField}>
              <label>Description</label>
              <textarea
                value={form.description}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="Summary of what this resource helps students accomplish..."
              />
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
                Publish resource
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
