"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ListChecks,
  Plus,
  Search,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { Modal, StatusBadge } from "../../app/admin/components/AdminUI";
import WiseSelect from "../common/WiseSelect";
import { useLanguage } from "../../i18n/LanguageContext";
import { PRIORITY_OPTIONS } from "../../lib/apiMappers";
import { assignmentsApi } from "../../lib/services/assignmentsApi";

const ASSIGNMENT_TYPE_OPTIONS = [
  { value: "", en: "All types", ru: "Все типы" },
  { value: "CORE", en: "Core", ru: "Основное" },
  { value: "RECOMMENDED", en: "Recommended", ru: "Рекомендованное" },
  { value: "CONDITIONAL", en: "Conditional", ru: "Условное" },
];

/**
 * Unified Task Bank Browser & Selector backed by the single `/assignments/templates` API.
 * Used across Assignments, Student Profile Assignments, Goals, and Milestones.
 * Selecting a task returns an independent template object without modifying the Task Bank record.
 */
export default function TaskBankPicker({
  open = true,
  asModal = false,
  selectedTemplateId = null,
  onSelect,
  onClose,
  title,
  subtitle,
}) {
  const { lang, tr } = useLanguage();
  const isRu = lang === "ru";

  const [templates, setTemplates] = useState([]);
  const [categories, setCategories] = useState([]);
  const [meta, setMeta] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [assignmentType, setAssignmentType] = useState("");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!open) return;
    let active = true;
    assignmentsApi
      .listCategories()
      .then((cats) => {
        if (active) setCategories(Array.isArray(cats) ? cats : []);
      })
      .catch(() => {
        if (active) setCategories([]);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const reqIdRef = useRef(0);

  const loadTemplates = useCallback(async () => {
    if (!open) return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError("");
    try {
      const res = await assignmentsApi.listTemplates({
        search: search.trim() || undefined,
        categoryId: categoryId || undefined,
        assignmentType: assignmentType || undefined,
        priority: priority || undefined,
        page,
        limit: 8,
      });
      if (reqIdRef.current !== reqId) return;
      setTemplates(res?.data || []);
      setMeta({
        page: res?.meta?.page || page,
        totalPages: Math.max(1, res?.meta?.totalPages || 1),
        total: res?.meta?.total || (res?.data || []).length,
      });
    } catch (err) {
      if (reqIdRef.current !== reqId) return;
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not load Task Bank.", "Не удалось загрузить банк заданий."),
      );
    } finally {
      if (reqIdRef.current === reqId) setLoading(false);
    }
  }, [open, search, categoryId, assignmentType, priority, page, tr]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadTemplates();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadTemplates]);

  if (!open) return null;

  const content = (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Filter Bar */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(180px, 2fr) repeat(3, minmax(120px, 1fr))",
          gap: 8,
          alignItems: "center",
        }}
      >
        <div className={styles.searchInputWrap}>
          <Search size={14} />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={tr("Search Task Bank...", "Поиск в банке заданий...")}
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setPage(1);
              }}
              style={{
                background: "none",
                border: 0,
                cursor: "pointer",
                color: "var(--wise-muted)",
                display: "inline-flex",
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        <WiseSelect
          value={categoryId}
          onChange={(val) => {
            setCategoryId(val);
            setPage(1);
          }}
          options={[
            { value: "", label: tr("All categories", "Все категории") },
            ...categories.map((c) => ({ value: c.id, label: c.name })),
          ]}
        />

        <WiseSelect
          value={assignmentType}
          onChange={(val) => {
            setAssignmentType(val);
            setPage(1);
          }}
          options={ASSIGNMENT_TYPE_OPTIONS.map((o) => ({
            value: o.value,
            label: isRu ? o.ru : o.en,
          }))}
        />

        <WiseSelect
          value={priority}
          onChange={(val) => {
            setPriority(val);
            setPage(1);
          }}
          options={[
            { value: "", label: tr("All priorities", "Все приоритеты") },
            ...PRIORITY_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
          ]}
        />
      </div>

      {error && (
        <div
          style={{
            padding: "9px 12px",
            borderRadius: 10,
            background: "var(--wise-danger-bg)",
            border: "1px solid var(--wise-danger-border)",
            color: "var(--wise-danger-text)",
            fontSize: 12.5,
          }}
        >
          {error}
        </div>
      )}

      {/* Templates List */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          maxHeight: asModal ? 420 : 300,
          overflowY: "auto",
          paddingRight: 2,
        }}
      >
        {loading && templates.length === 0 ? (
          <div style={{ padding: 20, textAlign: "center", fontSize: 13, color: "var(--wise-muted)" }}>
            {tr("Loading Task Bank...", "Загрузка банка заданий...")}
          </div>
        ) : templates.length === 0 ? (
          <div
            style={{
              padding: 20,
              textAlign: "center",
              borderRadius: 10,
              border: "1px dashed var(--wise-border)",
              color: "var(--wise-muted)",
              fontSize: 13,
            }}
          >
            {tr("No tasks match your filters in the Task Bank.", "В банке заданий ничего не найдено.")}
          </div>
        ) : (
          templates.map((tpl) => {
            const isSelected = selectedTemplateId && selectedTemplateId === tpl.id;
            const displayTitle = isRu && tpl.titleRu ? tpl.titleRu : tpl.title;
            const displayDesc =
              (isRu && tpl.descriptionRu ? tpl.descriptionRu : tpl.description) ||
              tpl.instructions ||
              "";
            const checklistCount = Array.isArray(tpl.checklist) ? tpl.checklist.length : 0;

            return (
              <div
                key={tpl.id}
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: isSelected
                    ? "1.5px solid var(--wise-accent)"
                    : "1px solid var(--wise-border)",
                  background: isSelected
                    ? "var(--wise-info-bg)"
                    : "var(--wise-surface)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 13.5, color: "var(--wise-navy)" }}>
                      {displayTitle}
                    </strong>
                    {tpl.category && (
                      <span className={`${styles.badge} ${styles.badgeBlue}`} style={{ fontSize: 10.5 }}>
                        {tpl.category}
                      </span>
                    )}
                    {tpl.subcategory && (
                      <span className={`${styles.badge} ${styles.badgeGray}`} style={{ fontSize: 10.5 }}>
                        {tpl.subcategory}
                      </span>
                    )}
                    <StatusBadge value={tpl.priority} />
                  </div>
                  {displayDesc && (
                    <p
                      style={{
                        margin: "4px 0 0",
                        fontSize: 12,
                        color: "var(--wise-text-secondary)",
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {displayDesc}
                    </p>
                  )}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      marginTop: 5,
                      fontSize: 11.5,
                      color: "var(--wise-muted)",
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Clock size={11} /> {tpl.defaultDays ?? 7} {tr("days", "дн.")}
                    </span>
                    {checklistCount > 0 && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <ListChecks size={11} /> {checklistCount} {tr("checklist items", "пункт. чек-листа")}
                      </span>
                    )}
                    {tpl.assignmentType && (
                      <span>{tpl.assignmentType}</span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  className={isSelected ? styles.primaryButton : styles.smallButton}
                  style={{ flexShrink: 0 }}
                  onClick={() => onSelect?.(tpl)}
                >
                  {isSelected ? (
                    <>
                      <Check size={13} /> {tr("Selected", "Выбрано")}
                    </>
                  ) : (
                    <>
                      <Plus size={13} /> {tr("Use Task", "Выбрать")}
                    </>
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 12,
          color: "var(--wise-muted)",
          paddingTop: 4,
          borderTop: "1px solid var(--wise-border)",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <BookOpen size={13} />
          {tr(`Task Bank: ${meta.total} template(s)`, `Банк заданий: ${meta.total} шабл.`)}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className={styles.iconActionBtn}
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            title={tr("Previous page", "Предыдущая страница")}
          >
            <ChevronLeft size={14} />
          </button>
          <span>
            {meta.page} / {meta.totalPages}
          </span>
          <button
            type="button"
            className={styles.iconActionBtn}
            disabled={page >= meta.totalPages || loading}
            onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
            title={tr("Next page", "Следующая страница")}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );

  if (asModal) {
    return (
      <Modal
        title={title || tr("Choose from Unified Task Bank", "Выбрать из единого банка заданий")}
        subtitle={
          subtitle ||
          tr(
            "Selecting a task creates an independent assignment copy — the original Task Bank template stays unchanged.",
            "Выбор задания создаёт независимую копию — исходная запись в банке заданий остаётся без изменений.",
          )
        }
        onClose={onClose}
        maxWidth={780}
      >
        {content}
      </Modal>
    );
  }

  return (
    <div
      style={{
        padding: 12,
        borderRadius: 12,
        border: "1px solid var(--wise-border)",
        background: "var(--wise-surface-alt)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 10,
        }}
      >
        <strong style={{ fontSize: 13, color: "var(--wise-navy)", display: "inline-flex", alignItems: "center", gap: 6 }}>
          <BookOpen size={14} />
          {title || tr("Unified Task Bank", "Единый банк заданий")}
        </strong>
        {onClose && (
          <button
            type="button"
            className={styles.smallButton}
            onClick={onClose}
          >
            <X size={12} /> {tr("Close", "Скрыть")}
          </button>
        )}
      </div>
      {content}
    </div>
  );
}
