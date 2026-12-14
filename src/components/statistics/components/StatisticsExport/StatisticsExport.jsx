"use client";

import { Download, RefreshCw } from "lucide-react";
import { useLanguage } from "../../../../i18n/LanguageContext";
import styles from "./StatisticsExport.module.css";

export default function StatisticsExport({
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
  onRefresh,
  onExportPdf,
  loading,
  exporting,
  canExport = true,
}) {
  const { tr } = useLanguage();

  return (
    <div className={styles.controls}>
      <input
        type="date"
        aria-label={tr("From date", "Дата начала")}
        className={styles.dateInput}
        value={fromDate}
        onChange={(e) => onFromDateChange(e.target.value)}
      />
      <input
        type="date"
        aria-label={tr("To date", "Дата окончания")}
        className={styles.dateInput}
        value={toDate}
        onChange={(e) => onToDateChange(e.target.value)}
      />
      <button
        type="button"
        className={styles.iconButton}
        onClick={onRefresh}
        disabled={loading}
      >
        <RefreshCw size={14} />
        <span>{tr("Refresh", "Обновить")}</span>
      </button>
      <button
        type="button"
        className={styles.exportButton}
        onClick={onExportPdf}
        disabled={exporting || loading || !canExport}
      >
        <Download size={14} />
        <span>
          {exporting
            ? tr("Generating PDF...", "Создание PDF...")
            : tr("Export PDF", "Экспорт PDF")}
        </span>
      </button>
    </div>
  );
}
