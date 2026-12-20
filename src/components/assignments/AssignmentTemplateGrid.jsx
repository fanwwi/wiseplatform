"use client";

import {
  Archive,
  Clock,
  Copy,
  Lock,
  Pencil,
  RotateCcw,
  Send,
  Tag,
  Trash2,
} from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { StatusBadge } from "../../app/admin/components/AdminUI";
import styles from "./AssignmentTemplateGrid.module.css";

/**
 * Shared reusable assignment template bank card grid for Admin, Curator, and Mentor portals.
 */
export default function AssignmentTemplateGrid({
  templates,
  mode = "admin",
  currentUser = null,
  canAssign = true,
  onUseTemplate,
  onDuplicate,
  onEdit,
  onToggleArchive,
  onDelete,
  tr,
}) {
  return (
    <div className={styles.grid}>
      {templates.map((tpl) => {
        const isOwner =
          mode === "admin" ||
          Boolean(
            currentUser?.id &&
              (tpl.createdById === currentUser.id || currentUser.role === "ADMIN"),
          );

        return (
          <article
            key={tpl.id}
            className={`${styles.card} ${tpl.isArchived ? styles.cardArchived : ""}`}
          >
            <div>
              <div className={styles.topRow}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span className={`${adminStyles.badge} ${adminStyles.badgeBlue}`}>
                    <Tag size={11} className={styles.tagIcon} />
                    {tpl.category || tr("General", "Общая")}
                  </span>
                  {tpl.subcategory && (
                    <span className={`${adminStyles.badge} ${adminStyles.badgePurple}`}>
                      {tpl.subcategory}
                    </span>
                  )}
                  {tpl.assignmentType && (
                    <span className={`${adminStyles.badge} ${adminStyles.badgeMuted}`}>
                      {tpl.assignmentType}
                    </span>
                  )}
                </div>
                <div className={styles.badgeGroup}>
                  <StatusBadge value={tpl.priority} />
                  {mode === "admin" ? (
                    <span className={`${adminStyles.badge} ${adminStyles.badgeMuted}`}>
                      v{tpl.currentVersion}
                    </span>
                  ) : (
                    isOwner && (
                      <span className={`${adminStyles.badge} ${adminStyles.badgeMuted}`}>
                        {tr("Mine", "Мой")}
                      </span>
                    )
                  )}
                </div>
              </div>
              <h3 className={styles.title}>{tpl.title}</h3>
              <p className={styles.description}>
                {tpl.description ||
                  tr("Reusable admissions task template.", "Готовый шаблон задания для студентов.")}
              </p>
              {tpl.createdByName && (
                <div className={styles.author}>
                  {tr("Author:", "Автор:")} {tpl.createdByName}
                </div>
              )}
            </div>

            <div className={styles.footer}>
              <span className={styles.daysLabel}>
                <Clock size={12} /> {tpl.defaultDays}{" "}
                {mode === "admin"
                  ? tr("days window", "дн. на выполнение")
                  : tr("days", "дн.")}
              </span>
              <div className={adminStyles.rowActions}>
                {!tpl.isArchived &&
                  (canAssign ? (
                    <button
                      type="button"
                      className={adminStyles.smallButton}
                      onClick={() => onUseTemplate(tpl)}
                    >
                      <Send size={12} /> {tr("Use & Assign", "Использовать")}
                    </button>
                  ) : (
                    <span className={styles.lockedText}>
                      <Lock size={12} />
                      {mode === "mentor"
                        ? tr("Assigned students required", "Нужны назначенные студенты")
                        : tr("Primary students required", "Нужны основные студенты")}
                    </span>
                  ))}
                <button
                  type="button"
                  className={adminStyles.iconActionBtn}
                  onClick={() => onDuplicate(tpl)}
                  title={
                    mode === "admin"
                      ? tr("Duplicate", "Копировать")
                      : tr("Duplicate to customize", "Копировать под себя")
                  }
                >
                  <Copy size={13} />
                </button>
                {isOwner && !tpl.isArchived && (
                  <button
                    type="button"
                    className={adminStyles.iconActionBtn}
                    onClick={() => onEdit(tpl)}
                    title={mode === "admin" ? tr("Edit", "Редактировать") : tr("Edit my template", "Редактировать")}
                  >
                    <Pencil size={13} />
                  </button>
                )}
                {mode === "admin" && onToggleArchive && (
                  <button
                    type="button"
                    className={`${adminStyles.iconActionBtn} ${
                      !tpl.isArchived ? adminStyles.iconActionDanger : ""
                    }`}
                    onClick={() => onToggleArchive(tpl)}
                    title={tpl.isArchived ? tr("Restore", "Восстановить") : tr("Archive", "Архивировать")}
                  >
                    {tpl.isArchived ? <RotateCcw size={13} /> : <Archive size={13} />}
                  </button>
                )}
                {isOwner && onDelete && (
                  <button
                    type="button"
                    className={`${adminStyles.iconActionBtn} ${adminStyles.iconActionDanger}`}
                    onClick={() => onDelete(tpl)}
                    title={
                      mode === "admin"
                        ? tr("Delete permanently", "Удалить")
                        : tr("Delete my template", "Удалить")
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
