"use client";

import { LogOut, ShieldCheck } from "lucide-react";
import { Modal } from "../../app/admin/components/AdminUI";
import adminStyles from "../../app/admin/Admin.module.css";
import { useLanguage } from "../../i18n/LanguageContext";
import modalStyles from "./LogoutConfirmModal.module.css";

export default function LogoutConfirmModal({
  title,
  subtitle,
  signedInLabel,
  email,
  onConfirm,
  onCancel,
}) {
  const { t } = useLanguage();

  return (
    <Modal title={title} subtitle={subtitle} onClose={onCancel} maxWidth={420}>
      <div className={modalStyles.identityCard}>
        <ShieldCheck size={18} color="var(--wise-accent-text)" />
        <span>
          {signedInLabel} {email}
        </span>
      </div>

      <div className={adminStyles.modalActions}>
        <button
          type="button"
          className={adminStyles.secondaryButton}
          onClick={onCancel}
        >
          {t("common.staySignedIn")}
        </button>
        <button
          type="button"
          className={`${adminStyles.primaryButton} ${modalStyles.logoutConfirmBtn}`}
          onClick={onConfirm}
        >
          <LogOut size={16} />
          {t("common.logout")}
        </button>
      </div>
    </Modal>
  );
}
