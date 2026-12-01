"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { useLanguage } from "../../../../i18n/LanguageContext";
import styles from "./AddUniversityModal.module.css";

const initialForm = {
  name: "",
  location: "",
  country: "USA",
  major: "",
  deadline: "",
  website: "",
};

export default function AddUniversityModal({ onClose, onAdd }) {
  const { tr } = useLanguage();
  const [form, setForm] = useState(initialForm);

  function handleChange(e) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function handleSubmit(e) {
    e.preventDefault();

    if (!form.name.trim()) return;

    onAdd({
      ...form,
      location: form.location || form.country,
      id: Date.now(),
      status: "Researching",
      type: "Not specified",
      color: "#1769ea",
      initials: form.name
        .split(" ")
        .map((word) => word[0])
        .join("")
        .slice(0, 3)
        .toUpperCase(),
      financialAid: "Not specified",
    });

    setForm(initialForm);
    onClose();
  }

  return (
    <div
      className={styles.overlay}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className={styles.modal} onSubmit={handleSubmit}>
        <div className={styles.header}>
          <div>
            <h2>{tr("Add university", "Добавить университет")}</h2>
            <p>{tr("Add a university to your application list.", "Добавьте университет в свой список поступлений.")}</p>
          </div>

          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label={tr("Close", "Закрыть")}
          >
            <X size={20} />
          </button>
        </div>

        <label>
          {tr("University name *", "Название университета *")}
          <input
            name="name"
            required
            value={form.name}
            onChange={handleChange}
            placeholder={tr("e.g. Harvard University", "например, Harvard University")}
          />
        </label>

        <label>
          {tr("Location", "Локация")}
          <input
            name="location"
            value={form.location}
            onChange={handleChange}
            placeholder={tr("City, state, country", "Город, штат, страна")}
          />
        </label>

        <label>
          {tr("Country", "Страна")}
          <select name="country" value={form.country} onChange={handleChange}>
            <option value="USA">{tr("United States", "США")}</option>
            <option value="UK">{tr("United Kingdom", "Великобритания")}</option>
            <option value="Canada">{tr("Canada", "Канада")}</option>
            <option value="Singapore">{tr("Singapore", "Сингапур")}</option>
            <option value="Other">{tr("Other", "Другая")}</option>
          </select>
        </label>

        <label>
          {tr("Intended major", "Выбранная специальность")}
          <input
            name="major"
            value={form.major}
            onChange={handleChange}
            placeholder={tr("e.g. Computer Science", "например, Computer Science")}
          />
        </label>

        <label>
          {tr("Application deadline", "Дедлайн подачи")}
          <input
            type="date"
            name="deadline"
            value={form.deadline}
            onChange={handleChange}
          />
        </label>

        <label>
          {tr("University website", "Сайт университета")}
          <input
            type="url"
            name="website"
            value={form.website}
            onChange={handleChange}
            placeholder="https://..."
          />
        </label>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.cancelButton}
            onClick={onClose}
          >
            {tr("Cancel", "Отмена")}
          </button>

          <button type="submit" className={styles.submitButton}>
            <Plus size={17} />
            {tr("Add university", "Добавить университет")}
          </button>
        </div>
      </form>
    </div>
  );
}
