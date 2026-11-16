"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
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
            <h2>Add university</h2>
            <p>Add a university to your application list.</p>
          </div>

          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>

        <label>
          University name *
          <input
            name="name"
            required
            value={form.name}
            onChange={handleChange}
            placeholder="e.g. Harvard University"
          />
        </label>

        <label>
          Location
          <input
            name="location"
            value={form.location}
            onChange={handleChange}
            placeholder="City, state, country"
          />
        </label>

        <label>
          Country
          <select name="country" value={form.country} onChange={handleChange}>
            <option value="USA">United States</option>
            <option value="UK">United Kingdom</option>
            <option value="Canada">Canada</option>
            <option value="Singapore">Singapore</option>
            <option value="Other">Other</option>
          </select>
        </label>

        <label>
          Intended major
          <input
            name="major"
            value={form.major}
            onChange={handleChange}
            placeholder="e.g. Computer Science"
          />
        </label>

        <label>
          Application deadline
          <input
            type="date"
            name="deadline"
            value={form.deadline}
            onChange={handleChange}
          />
        </label>

        <label>
          University website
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
            Cancel
          </button>

          <button type="submit" className={styles.submitButton}>
            <Plus size={17} />
            Add university
          </button>
        </div>
      </form>
    </div>
  );
}
