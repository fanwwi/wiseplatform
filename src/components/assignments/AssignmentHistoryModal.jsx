"use client";

import { ShieldAlert, XCircle } from "lucide-react";
import adminStyles from "../../app/admin/Admin.module.css";
import { Modal } from "../../app/admin/components/AdminUI";
import CreatorRoleBadge from "../common/CreatorRoleBadge";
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
          {historyModal.data.activityLogs.map((l) => {
            const isAdminOverride =
              Boolean(l.metadata?.isAdminOverride) ||
              String(l.actionType || "").startsWith("ADMIN_OVERRIDE");
            const isNotAccepted = String(l.actionType || "").includes("NOT_ACCEPTED");
            return (
              <div
                key={`log-${l.id}`}
                className={adminStyles.listItem}
                style={
                  isAdminOverride
                    ? {
                        borderColor: "var(--wise-warning-border)",
                        background: "var(--wise-warning-bg)",
                      }
                    : isNotAccepted
                      ? {
                          borderColor: "var(--wise-danger-border)",
                          background: "var(--wise-danger-bg)",
                        }
                      : undefined
                }
              >
                <div style={{ width: "100%" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <strong>{l.actionType}</strong>
                    {isAdminOverride && (
                      <span className={`${adminStyles.badge} ${adminStyles.badgeWarning}`}>
                        <ShieldAlert size={11} />
                        {tr("Admin Override", "Решение администратора")}
                      </span>
                    )}
                    {isNotAccepted && (
                      <span className={`${adminStyles.badge} ${adminStyles.badgeDanger}`}>
                        <XCircle size={11} />
                        {tr("Not Accepted", "Не принято")}
                      </span>
                    )}
                    {l.actorRole && (
                      <CreatorRoleBadge
                        role={l.actorRole}
                        name={l.actorName}
                        compact
                      />
                    )}
                  </div>
                  <p className={styles.historyReason}>{l.description}</p>
                  {l.metadata?.overrideReason && (
                    <p className={styles.historyReason} style={{ fontWeight: 600 }}>
                      {tr("Override reason:", "Причина вмешательства:")} {l.metadata.overrideReason}
                    </p>
                  )}
                  <span className={styles.metaTimestamp}>
                    {[
                      !l.actorRole ? l.actorName : "",
                      l.createdAt ? formatDateTime(l.createdAt, locale) : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
