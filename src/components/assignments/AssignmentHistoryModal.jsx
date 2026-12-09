"use client";

import adminStyles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import { formatDateTime } from "../../lib/formatters";
import styles from "./AssignmentModals.module.css";

export default function AssignmentHistoryModal({ historyModal, onClose, locale = "en", tr }) {
  if (!historyModal) return null;

  const hasEntries =
    historyModal.data &&
    (historyModal.data.activityLogs.length > 0 || historyModal.data.deadlineHistory.length > 0);

  return (
    <Modal
      title={`${tr("Assignment History", "История задания")}: ${historyModal.item.title}`}
      onClose={onClose}
    >
      {historyModal.loading ? (
        <p className={styles.mutedText}>{tr("Loading history...", "Загрузка истории...")}</p>
      ) : !hasEntries ? (
        <p className={styles.mutedText}>
          {tr("No audit entries recorded yet.", "Записей истории пока нет.")}
        </p>
      ) : (
        <div className={adminStyles.listStack}>
          {historyModal.data.deadlineHistory.map((d) => (
            <div key={`dl-${d.id}`} className={adminStyles.listItem}>
              <div>
                <strong>
                  {tr("Deadline changed", "Перенос срока")}: {d.previousDueAt} → {d.newDueAt}
                </strong>
                {d.reason && <p className={styles.historyReason}>{d.reason}</p>}
                {(d.changedByName || d.changedAt) && (
                  <span className={styles.metaTimestamp}>
                    {[d.changedByName, d.changedAt ? formatDateTime(d.changedAt, locale) : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </div>
            </div>
          ))}
          {historyModal.data.activityLogs.map((l) => (
            <div key={`log-${l.id}`} className={adminStyles.listItem}>
              <div>
                <strong>{l.actionType}</strong>
                <p className={styles.historyReason}>{l.description}</p>
                <span className={styles.metaTimestamp}>
                  {[l.actorName, l.createdAt ? formatDateTime(l.createdAt, locale) : ""]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
