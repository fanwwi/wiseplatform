"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Globe, Save } from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { useAuth } from "../../app/providers/AuthProvider";
import { useLanguage } from "../../i18n/LanguageContext";
import { authApi } from "../../lib/services/authApi";
import {
  formatTimezoneLabel,
  getTimezoneOptions,
  resolveDefaultTimezone,
} from "../../lib/timezoneUtils";
import WiseSelect from "./WiseSelect";

export default function AccountTimezoneCard({ onSaved, title, subtitle }) {
  const { user, getCurrentUser } = useAuth();
  const { tr, locale } = useLanguage();

  const savedRawTz = user?.timezone || "";
  const effectiveSavedTz = resolveDefaultTimezone(savedRawTz);

  const [draftTz, setDraftTz] = useState(null);
  const selectedTz = draftTz ?? effectiveSavedTz;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(t);
  }, [notice]);

  const options = useMemo(
    () => getTimezoneOptions([selectedTz], locale),
    [selectedTz, locale],
  );

  const isLegacyUnset = !savedRawTz || savedRawTz === "UTC";
  const hasChanged = selectedTz !== effectiveSavedTz || isLegacyUnset;

  async function handleSave(e) {
    e.preventDefault();
    if (!selectedTz || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await authApi.updateMyPreferences({ timezone: selectedTz });
      await getCurrentUser({ skipAuthRefresh: true }).catch(() => {});
      setDraftTz(null);
      setNotice(
        tr(
          `Time zone saved: ${formatTimezoneLabel(selectedTz, "en")}`,
          `Часовой пояс сохранён: ${formatTimezoneLabel(selectedTz, "ru")}`,
        ),
      );
      onSaved?.(selectedTz);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not save time zone.", "Не удалось сохранить часовой пояс."),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={adminStyles.panel}>
      <div className={adminStyles.panelHeader}>
        <div>
          <h2 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Globe size={16} />
            {title || tr("Account Time Zone", "Часовой пояс аккаунта")}
          </h2>
          <p>
            {subtitle ||
              tr(
                "Used by default for meetings, time slots, deadlines, and calendar sync.",
                "Используется по умолчанию для встреч, временных слотов, дедлайнов и синхронизации календаря.",
              )}
          </p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            marginBottom: 12,
            padding: "10px 12px",
            borderRadius: 10,
            background: "var(--wise-success-bg)",
            border: "1px solid var(--wise-success-border)",
            color: "var(--wise-success-text)",
            fontSize: 13,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <CheckCircle2 size={15} />
          <span>{notice}</span>
        </div>
      )}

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

      <form
        onSubmit={handleSave}
        style={{
          display: "flex",
          alignItems: "flex-end",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div
          className={adminStyles.formField}
          style={{ flex: "1 1 280px", marginBottom: 0 }}
        >
          <label>{tr("Time Zone", "Часовой пояс")}</label>
          <WiseSelect
            ariaLabel={tr("Account Time Zone", "Часовой пояс аккаунта")}
            value={selectedTz}
            onChange={setDraftTz}
            options={options}
          />
        </div>

        <button
          type="submit"
          className={adminStyles.primaryButton}
          disabled={saving || !hasChanged}
          style={{ height: 40, flexShrink: 0 }}
        >
          <Save size={14} />
          {saving
            ? tr("Saving...", "Сохранение...")
            : tr("Save Time Zone", "Сохранить пояс")}
        </button>
      </form>
    </section>
  );
}
