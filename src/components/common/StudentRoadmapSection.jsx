"use client";

import { useState } from "react";
import {
  Check,
  ExternalLink,
  Link2,
  Map,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";

import styles from "../../app/admin/Admin.module.css";
import { useLanguage } from "../../i18n/LanguageContext";
import { studentsApi } from "../../lib/services/studentsApi";
import { toSafeExternalUrl } from "../../lib/urlSafety";
import FieldVisibilityBadge from "./FieldVisibilityBadge";
import { RoadmapStatusBadge } from "./RoadmapBadge";

/**
 * Student Roadmap management & display card for student profiles.
 * - Displays Roadmap status ("Roadmap Available" / "No Roadmap").
 * - Displays a "View Roadmap" button when a valid HTTP/HTTPS URL exists.
 * - Allows Admin and Primary Curator (when canEdit=true) to add, edit/replace,
 *   and remove the external Roadmap URL directly from the profile.
 * - Students and Secondary Curators see a strictly read-only view (canEdit=false).
 */
export default function StudentRoadmapSection({
  student,
  canEdit = false,
  isStudentView = false,
  onSaved,
}) {
  const { tr } = useLanguage();
  const safeUrl = toSafeExternalUrl(student?.roadmapUrl);

  const [isEditing, setIsEditing] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  if (!student) return null;

  function openEditor() {
    if (!canEdit) return;
    setUrlInput(safeUrl || "");
    setError("");
    setConfirmRemove(false);
    setIsEditing(true);
  }

  function closeEditor() {
    setIsEditing(false);
    setError("");
  }

  async function handleSave(e) {
    e.preventDefault();
    if (!canEdit) return;
    const trimmed = urlInput.trim();

    if (!trimmed) {
      setError(
        tr(
          "Please enter a valid http:// or https:// Roadmap URL, or use Remove to clear an existing link.",
          "Введите корректную ссылку http:// или https:// на Roadmap или нажмите «Удалить», чтобы убрать текущую ссылку.",
        ),
      );
      return;
    }

    const validated = toSafeExternalUrl(trimmed);
    if (!validated) {
      setError(
        tr(
          "Only valid http:// or https:// URLs without embedded credentials are allowed.",
          "Разрешены только корректные ссылки http:// или https:// без встроенных учётных данных.",
        ),
      );
      return;
    }

    setBusy(true);
    setError("");
    try {
      const hadExisting = Boolean(safeUrl);
      const updated = await studentsApi.update(student.id, {
        roadmapUrl: trimmed,
      });
      setIsEditing(false);
      onSaved?.(updated, hadExisting ? "updated" : "added");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not save Roadmap URL.", "Не удалось сохранить ссылку на Roadmap."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    if (!canEdit) return;
    setBusy(true);
    setError("");
    try {
      const updated = await studentsApi.update(student.id, {
        roadmapUrl: null,
      });
      setConfirmRemove(false);
      setIsEditing(false);
      onSaved?.(updated, "removed");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not remove Roadmap URL.", "Не удалось удалить ссылку на Roadmap."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} style={{ marginBottom: 18 }}>
      <div
        className={styles.panelHeader}
        style={{ marginBottom: isEditing || safeUrl || error ? 14 : 0 }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h2 style={{ display: "inline-flex", alignItems: "center", gap: 7, margin: 0 }}>
              <Map size={17} color="var(--wise-accent-text)" />
              {tr("Student Roadmap", "Индивидуальный Roadmap")}
            </h2>
            <RoadmapStatusBadge roadmapUrl={safeUrl} />
            {!isStudentView && (
              <FieldVisibilityBadge visibility="student_visible" compact />
            )}
          </div>
          <p style={{ marginTop: 4 }}>
            {isStudentView
              ? tr(
                  "Your personalized admissions roadmap managed by your curator, mentor, and admin team.",
                  "Ваш персональный план поступления, которым управляют куратор, ментор и администратор.",
                )
              : canEdit
                ? tr(
                    "Attach an external HTTP/HTTPS Roadmap URL for this student. Changes appear immediately across lists and profiles.",
                    "Прикрепите внешнюю ссылку HTTP/HTTPS на Roadmap студента. Изменения сразу отображаются в списке и профиле.",
                  )
                : tr(
                    "External admissions Roadmap link assigned to this student (read-only).",
                    "Внешняя ссылка на Roadmap студента (только чтение).",
                  )}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {safeUrl && !isEditing && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.primaryButton}
              style={{ textDecoration: "none" }}
            >
              <ExternalLink size={14} />
              {tr("View Roadmap", "Открыть Roadmap")}
            </a>
          )}

          {canEdit && !isEditing && (
            <>
              {safeUrl ? (
                <>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={openEditor}
                    disabled={busy}
                  >
                    <Pencil size={14} />
                    {tr("Edit Link", "Изменить ссылку")}
                  </button>
                  {!confirmRemove ? (
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => {
                        setError("");
                        setConfirmRemove(true);
                      }}
                      disabled={busy}
                      style={{ color: "var(--wise-danger-text)" }}
                    >
                      <Trash2 size={14} />
                      {tr("Remove", "Удалить")}
                    </button>
                  ) : (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={handleRemove}
                        disabled={busy}
                        style={{
                          background: "var(--wise-danger-bg)",
                          borderColor: "var(--wise-danger-border)",
                          color: "var(--wise-danger-text)",
                          fontWeight: 650,
                        }}
                      >
                        <Check size={13} />
                        {busy
                          ? tr("Removing...", "Удаление...")
                          : tr("Confirm Remove", "Подтвердить удаление")}
                      </button>
                      <button
                        type="button"
                        className={styles.smallButton}
                        onClick={() => setConfirmRemove(false)}
                        disabled={busy}
                      >
                        <X size={13} />
                        {tr("Cancel", "Отмена")}
                      </button>
                    </span>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className={styles.primaryButton}
                  onClick={openEditor}
                  disabled={busy}
                >
                  <Plus size={14} />
                  {tr("Add Roadmap", "Добавить Roadmap")}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: 10,
            background: "var(--wise-danger-bg)",
            border: "1px solid var(--wise-danger-border)",
            color: "var(--wise-danger-text)",
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {isEditing && canEdit ? (
        <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className={styles.formField} style={{ marginBottom: 0 }}>
            <label htmlFor={`roadmap-url-input-${student.id}`}>
              {tr("External Roadmap URL (http:// or https://)", "Внешняя ссылка на Roadmap (http:// или https://)")}
            </label>
            <input
              id={`roadmap-url-input-${student.id}`}
              type="text"
              inputMode="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (error) setError("");
              }}
              placeholder="https://docs.google.com/... or https://notion.so/..."
              autoFocus
              disabled={busy}
            />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="submit"
              className={styles.primaryButton}
              disabled={busy}
            >
              <Check size={14} />
              {busy
                ? tr("Saving...", "Сохранение...")
                : safeUrl
                  ? tr("Update Roadmap", "Обновить Roadmap")
                  : tr("Save Roadmap", "Сохранить Roadmap")}
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={closeEditor}
              disabled={busy}
            >
              <X size={14} />
              {tr("Cancel", "Отмена")}
            </button>
          </div>
        </form>
      ) : safeUrl ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--wise-surface-alt)",
            border: "1px solid var(--wise-border)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              minWidth: 0,
              flex: "1 1 260px",
            }}
          >
            <Link2 size={15} color="var(--wise-accent-text)" style={{ flexShrink: 0 }} />
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={safeUrl}
              style={{
                color: "var(--wise-accent-text)",
                fontSize: 13,
                fontWeight: 550,
                textDecoration: "none",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {safeUrl}
            </a>
          </div>
        </div>
      ) : (
        <div
          style={{
            marginTop: 10,
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--wise-surface-alt)",
            border: "1px dashed var(--wise-border-strong)",
            color: "var(--wise-muted)",
            fontSize: 13,
          }}
        >
          {tr(
            "No Roadmap URL has been assigned to this student yet.",
            "Для этого студента ссылка на Roadmap ещё не назначена.",
          )}
        </div>
      )}
    </section>
  );
}
