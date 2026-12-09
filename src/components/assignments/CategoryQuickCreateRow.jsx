"use client";

import { Plus } from "lucide-react";
import adminStyles from "../../app/admin/Admin.module.css";
import styles from "./AssignmentModals.module.css";

export default function CategoryQuickCreateRow({
  value,
  onChange,
  onAdd,
  disabled,
  placeholder,
  addLabel,
}) {
  return (
    <div className={styles.quickCatRow}>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={styles.quickCatInput}
      />
      <button
        type="button"
        className={adminStyles.smallButton}
        disabled={disabled || !value.trim()}
        onClick={onAdd}
      >
        <Plus size={12} /> {addLabel}
      </button>
    </div>
  );
}
