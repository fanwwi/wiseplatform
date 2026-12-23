"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Subtitles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import adminStyles from "../../../../app/admin/Admin.module.css";
import { useLanguage } from "../../../../i18n/LanguageContext";
import { learningApi } from "../../../../lib/services/learningApi";
import {
  COMMON_SUBTITLE_LANGUAGE_OPTIONS,
  FEATURED_SUBTITLE_LANGUAGES,
} from "../../../../lib/subtitles";
import styles from "./SubtitleManager.module.css";

const SAMPLE_VTT = `WEBVTT

00:00:01.000 --> 00:00:04.500
Welcome to this lesson.
`;

export default function SubtitleManager({
  lessonId,
  videoId = null,
  videos = [],
  refreshNonce = 0,
  onChanged,
}) {
  const { tr, lang } = useLanguage();
  const [pickedVideoId, setPickedVideoId] = useState(null);
  const realVideos = useMemo(
    () =>
      (Array.isArray(videos) ? videos : []).filter(
        (v) => v?.id && v.id !== lessonId && !v.isVirtual,
      ),
    [lessonId, videos],
  );
  const normalizedPropVideoId =
    videoId && videoId !== lessonId ? videoId : null;
  const selectedVideoId =
    normalizedPropVideoId ||
    (pickedVideoId && realVideos.some((v) => v.id === pickedVideoId)
      ? pickedVideoId
      : realVideos[0]?.id || null);

  const [tracks, setTracks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  // Editor state: { scopeKey, mode: "add" | "edit" | "replace", inputMode: "upload" | "text", subtitleId?, languageCode, languageLabel, content, file, isDefault }
  const editorScopeKey = `${lessonId || ""}:${selectedVideoId || ""}`;
  const [rawEditor, setRawEditor] = useState(null);
  const editor =
    rawEditor && rawEditor.scopeKey === editorScopeKey ? rawEditor : null;
  const setEditor = useCallback(
    (next) => {
      if (!next) {
        setRawEditor(null);
        return;
      }
      setRawEditor({ ...next, scopeKey: editorScopeKey });
    },
    [editorScopeKey],
  );
  const replaceInputRef = useRef(null);
  const [replaceTargetTrack, setReplaceTargetTrack] = useState(null);

  const loadSubtitles = useCallback(async () => {
    if (!lessonId) return;
    setLoading(true);
    try {
      const res = await learningApi.listSubtitles(lessonId, {
        ...(selectedVideoId ? { videoId: selectedVideoId } : {}),
      });
      setTracks(Array.isArray(res?.subtitles) ? res.subtitles : []);
      setError("");
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to load subtitles.", "Не удалось загрузить субтитры."),
      );
    } finally {
      setLoading(false);
    }
  }, [lessonId, selectedVideoId, tr]);

  useEffect(() => {
    if (!lessonId) return undefined;
    let active = true;
    learningApi
      .listSubtitles(lessonId, {
        ...(selectedVideoId ? { videoId: selectedVideoId } : {}),
      })
      .then((res) => {
        if (!active) return;
        setTracks(Array.isArray(res?.subtitles) ? res.subtitles : []);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err?.message ||
            tr("Failed to load subtitles.", "Не удалось загрузить субтитры."),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lessonId, refreshNonce, reloadTick, selectedVideoId, tr]);

  const tracksByCode = useMemo(() => {
    const map = new Map();
    for (const track of tracks) {
      map.set((track.languageCode || "").toLowerCase(), track);
    }
    return map;
  }, [tracks]);

  const displayRows = useMemo(() => {
    const rows = FEATURED_SUBTITLE_LANGUAGES.map((preset) => {
      const existing = tracksByCode.get(preset.code) || null;
      return {
        code: preset.code,
        label: existing?.languageLabel || (lang === "ru" ? preset.labelRu : preset.label),
        track: existing,
      };
    });
    const featuredCodes = new Set(FEATURED_SUBTITLE_LANGUAGES.map((p) => p.code));
    for (const track of tracks) {
      const code = (track.languageCode || "").toLowerCase();
      if (!featuredCodes.has(code)) {
        rows.push({
          code,
          label: track.languageLabel || code.toUpperCase(),
          track,
        });
      }
    }
    return rows;
  }, [lang, tracks, tracksByCode]);

  const openAddEditor = (presetCode = "en") => {
    const preset = COMMON_SUBTITLE_LANGUAGE_OPTIONS.find((o) => o.code === presetCode);
    setError("");
    setNotice("");
    setEditor({
      mode: "add",
      inputMode: "upload",
      languageCode: presetCode,
      languageLabel: preset ? preset.label : presetCode.toUpperCase(),
      content: SAMPLE_VTT,
      file: null,
      isDefault: tracks.length === 0,
    });
  };

  const openEditEditor = async (track) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const full = await learningApi.getSubtitle(lessonId, track.id);
      setEditor({
        mode: "edit",
        inputMode: "text",
        subtitleId: track.id,
        languageCode: full.languageCode,
        languageLabel: full.languageLabel,
        content: full.vttContent || "",
        file: null,
        isDefault: Boolean(full.isDefault),
      });
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to open subtitle editor.", "Не удалось открыть редактор субтитров."),
      );
    } finally {
      setSaving(false);
    }
  };

  const triggerReplaceFile = (track) => {
    setReplaceTargetTrack(track);
    if (replaceInputRef.current) {
      replaceInputRef.current.value = "";
      replaceInputRef.current.click();
    }
  };

  const handleReplaceFileChosen = async (event) => {
    const file = event.target.files?.[0];
    const target = replaceTargetTrack;
    setReplaceTargetTrack(null);
    if (!file || !target) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      await learningApi.replaceSubtitle(lessonId, target.id, { file });
      await loadSubtitles();
      onChanged?.();
      setNotice(
        tr(
          `Replaced ${target.languageLabel} subtitles with ${file.name}.`,
          `Субтитры (${target.languageLabel}) заменены файлом ${file.name}.`,
        ),
      );
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to replace subtitle file.", "Не удалось заменить файл субтитров."),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTrack = async (track) => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        tr(
          `Delete ${track.languageLabel} subtitles?`,
          `Удалить субтитры (${track.languageLabel})?`,
        ),
      )
    ) {
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");
    try {
      await learningApi.deleteSubtitle(lessonId, track.id);
      if (editor?.subtitleId === track.id) {
        setEditor(null);
      }
      await loadSubtitles();
      onChanged?.();
      setNotice(
        tr(
          `Deleted ${track.languageLabel} subtitles.`,
          `Субтитры (${track.languageLabel}) удалены.`,
        ),
      );
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to delete subtitles.", "Не удалось удалить субтитры."),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditor = async () => {
    if (!editor || saving) return;
    setSaving(true);
    setError("");
    setNotice("");

    try {
      if (editor.mode === "add") {
        if (editor.inputMode === "upload") {
          if (!editor.file) {
            setError(
              tr(
                "Please choose an .srt or .vtt file to upload.",
                "Выберите файл .srt или .vtt для загрузки.",
              ),
            );
            setSaving(false);
            return;
          }
          await learningApi.uploadSubtitle(lessonId, {
            file: editor.file,
            videoId: selectedVideoId || undefined,
            languageCode: editor.languageCode,
            languageLabel: editor.languageLabel,
            isDefault: editor.isDefault,
            replaceExisting: true,
          });
        } else {
          await learningApi.createSubtitle(lessonId, {
            videoId: selectedVideoId || undefined,
            languageCode: editor.languageCode,
            languageLabel: editor.languageLabel,
            content: editor.content,
            isDefault: editor.isDefault,
            replaceExisting: true,
          });
        }
        setNotice(
          tr(
            `Saved ${editor.languageLabel} subtitles.`,
            `Субтитры (${editor.languageLabel}) сохранены.`,
          ),
        );
      } else if (editor.mode === "edit" && editor.subtitleId) {
        if (editor.inputMode === "upload") {
          if (!editor.file) {
            setError(
              tr(
                "Please choose a replacement .srt or .vtt file to upload.",
                "Выберите новый файл .srt или .vtt для замены.",
              ),
            );
            setSaving(false);
            return;
          }
          await learningApi.replaceSubtitle(lessonId, editor.subtitleId, {
            file: editor.file,
            languageCode: editor.languageCode,
            languageLabel: editor.languageLabel,
            isDefault: editor.isDefault,
          });
        } else {
          await learningApi.updateSubtitle(lessonId, editor.subtitleId, {
            languageCode: editor.languageCode,
            languageLabel: editor.languageLabel,
            content: editor.content,
            isDefault: editor.isDefault,
          });
        }
        setNotice(
          tr(
            `Updated ${editor.languageLabel} subtitles.`,
            `Субтитры (${editor.languageLabel}) обновлены.`,
          ),
        );
      }

      setEditor(null);
      await loadSubtitles();
      onChanged?.();
    } catch (err) {
      setError(
        err?.message ||
          tr("Failed to save subtitles.", "Не удалось сохранить субтитры."),
      );
    } finally {
      setSaving(false);
    }
  };

  if (!lessonId) {
    return (
      <div className={styles.container}>
        <div className={styles.titleGroup}>
          <Subtitles size={16} />
          <span className={styles.title}>{tr("Subtitles", "Субтитры")}</span>
        </div>
        <p className={styles.subtitle}>
          {tr(
            "Save the lesson first to add, upload, or edit subtitles.",
            "Сначала сохраните урок, чтобы добавлять или редактировать субтитры.",
          )}
        </p>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div>
          <div className={styles.titleGroup}>
            <Subtitles size={16} />
            <h4 className={styles.title}>{tr("Subtitles", "Субтитры")}</h4>
          </div>
          <p className={styles.subtitle}>
            {tr(
              "Upload SRT/VTT files or write captions for each language. Students can toggle CC and switch languages during playback.",
              "Загрузите файлы SRT/VTT или введите субтитры для каждого языка. Ученики смогут включать и переключать субтитры во время просмотра.",
            )}
          </p>
        </div>

        <div className={styles.rowActions}>
          {!normalizedPropVideoId && realVideos.length > 1 && (
            <select
              className={styles.select}
              style={{ width: "auto" }}
              value={selectedVideoId || ""}
              onChange={(e) => {
                setPickedVideoId(e.target.value || null);
                setReloadTick((n) => n + 1);
              }}
              aria-label={tr("Select video part", "Выберите часть видео")}
            >
              {realVideos.map((v, idx) => (
                <option key={v.id} value={v.id}>
                  {v.title || `${tr("Video Part", "Видео часть")} ${idx + 1}`}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className={adminStyles.smallButton}
            disabled={loading || saving}
            onClick={() => void loadSubtitles()}
            title={tr("Refresh subtitles", "Обновить")}
          >
            <RefreshCw size={12} />
          </button>
          <button
            type="button"
            className={adminStyles.secondaryButton}
            disabled={saving}
            onClick={() => openAddEditor("en")}
          >
            <Plus size={13} /> {tr("Add Subtitle", "Добавить субтитры")}
          </button>
        </div>
      </div>

      {notice && <div className={styles.bannerSuccess}>{notice}</div>}
      {error && <div className={styles.bannerError}>{error}</div>}

      <input
        ref={replaceInputRef}
        type="file"
        accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain"
        style={{ display: "none" }}
        onChange={handleReplaceFileChosen}
      />

      <div className={styles.trackList}>
        {displayRows.map((row) => (
          <div key={row.code} className={styles.trackRow}>
            <div className={styles.trackInfo}>
              <span className={styles.langName}>{row.label}</span>
              {row.track ? (
                <>
                  <span className={styles.statusAvailable}>
                    {tr("Available", "Доступны")}
                  </span>
                  {row.track.isDefault && (
                    <span className={styles.defaultBadge}>
                      {tr("Default", "По умолчанию")}
                    </span>
                  )}
                  {row.track.originalFileName && (
                    <span className={styles.fileMeta}>{row.track.originalFileName}</span>
                  )}
                </>
              ) : (
                <span className={styles.statusMissing}>
                  {tr("Not added", "Не добавлены")}
                </span>
              )}
            </div>

            <div className={styles.rowActions}>
              {row.track ? (
                <>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    disabled={saving}
                    onClick={() => void openEditEditor(row.track)}
                  >
                    <Pencil size={12} /> {tr("Edit", "Редактировать")}
                  </button>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    disabled={saving}
                    onClick={() => triggerReplaceFile(row.track)}
                  >
                    <Upload size={12} /> {tr("Replace", "Заменить")}
                  </button>
                  <button
                    type="button"
                    className={adminStyles.smallButton}
                    disabled={saving}
                    onClick={() => void handleDeleteTrack(row.track)}
                    style={{ color: "var(--wise-danger-text, #dc2626)" }}
                  >
                    <Trash2 size={12} /> {tr("Delete", "Удалить")}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={adminStyles.smallButton}
                  disabled={saving}
                  onClick={() => openAddEditor(row.code)}
                >
                  <Plus size={12} /> {tr("Add subtitle", "Добавить")}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {editor && (
        <div className={styles.editorCard}>
          <div className={styles.editorHeader}>
            <h4>
              {editor.mode === "add"
                ? tr("Add Subtitle Track", "Добавить субтитры")
                : tr("Edit Subtitle Track", "Редактировать субтитры")}
            </h4>
            <button
              type="button"
              className={adminStyles.smallButton}
              onClick={() => setEditor(null)}
            >
              <X size={13} />
            </button>
          </div>

          <div className={styles.modeTabs}>
            <button
              type="button"
              className={`${adminStyles.filterPill} ${
                editor.inputMode === "upload" ? adminStyles.filterPillActive : ""
              }`}
              onClick={() => setEditor({ ...editor, inputMode: "upload" })}
            >
              <Upload size={12} /> {tr("Upload SRT / VTT File", "Загрузить SRT / VTT")}
            </button>
            <button
              type="button"
              className={`${adminStyles.filterPill} ${
                editor.inputMode === "text" ? adminStyles.filterPillActive : ""
              }`}
              onClick={() => setEditor({ ...editor, inputMode: "text" })}
            >
              <FileText size={12} /> {tr("Edit Subtitle Text", "Редактировать текст")}
            </button>
          </div>

          <div className={styles.formGrid}>
            <div className={styles.field}>
              <label className={styles.label}>{tr("Language", "Язык")}</label>
              <select
                className={styles.select}
                value={
                  COMMON_SUBTITLE_LANGUAGE_OPTIONS.some(
                    (o) => o.code === editor.languageCode,
                  )
                    ? editor.languageCode
                    : "custom"
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "custom") {
                    setEditor({ ...editor, languageCode: "", languageLabel: "" });
                  } else {
                    const opt = COMMON_SUBTITLE_LANGUAGE_OPTIONS.find(
                      (o) => o.code === val,
                    );
                    setEditor({
                      ...editor,
                      languageCode: val,
                      languageLabel: opt ? opt.label : val.toUpperCase(),
                    });
                  }
                }}
              >
                {COMMON_SUBTITLE_LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {lang === "ru" ? `${opt.labelRu} (${opt.code})` : `${opt.label} (${opt.code})`}
                  </option>
                ))}
                <option value="custom">{tr("Other language...", "Другой язык...")}</option>
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.label}>
                {tr("Language Code (ISO)", "Код языка (ISO)")}
              </label>
              <input
                className={styles.input}
                placeholder="en, ru, ky"
                value={editor.languageCode}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                onChange={(e) =>
                  setEditor({ ...editor, languageCode: e.target.value })
                }
              />
            </div>

            <div className={styles.field}>
              <label className={styles.label}>
                {tr("Display Label", "Отображаемое название")}
              </label>
              <input
                className={styles.input}
                placeholder="English"
                value={editor.languageLabel}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                onChange={(e) =>
                  setEditor({ ...editor, languageLabel: e.target.value })
                }
              />
            </div>
          </div>

          {editor.inputMode === "upload" ? (
            <div className={styles.field}>
              <label className={styles.label}>
                {tr("Subtitle File (.srt or .vtt)", "Файл субтитров (.srt или .vtt)")}
              </label>
              <input
                type="file"
                accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain"
                className={styles.input}
                onChange={(e) =>
                  setEditor({ ...editor, file: e.target.files?.[0] || null })
                }
              />
            </div>
          ) : (
            <div className={styles.field}>
              <label className={styles.label}>
                {tr("Subtitle Content (SRT or WebVTT)", "Текст субтитров (SRT или WebVTT)")}
              </label>
              <textarea
                className={styles.textarea}
                value={editor.content}
                onChange={(e) => setEditor({ ...editor, content: e.target.value })}
                placeholder={SAMPLE_VTT}
              />
            </div>
          )}

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={Boolean(editor.isDefault)}
              onChange={(e) =>
                setEditor({ ...editor, isDefault: e.target.checked })
              }
            />
            {tr(
              "Set as default subtitle language when captions are enabled",
              "Использовать как язык субтитров по умолчанию",
            )}
          </label>

          <div className={styles.editorActions}>
            <button
              type="button"
              className={adminStyles.secondaryButton}
              disabled={saving}
              onClick={() => setEditor(null)}
            >
              {tr("Cancel", "Отмена")}
            </button>
            <button
              type="button"
              className={adminStyles.primaryButton}
              disabled={saving}
              onClick={() => void handleSaveEditor()}
            >
              {saving
                ? tr("Saving...", "Сохранение...")
                : tr("Save Subtitles", "Сохранить субтитры")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
