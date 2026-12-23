"use client";

import { Download, ExternalLink, Link2, Paperclip } from "lucide-react";

import adminStyles from "../../app/admin/Admin.module.css";
import { documentsApi } from "../../lib/services/documentsApi";
import { toSafeDownloadUrl, toSafeExternalUrl } from "../../lib/urlSafety";
import styles from "./GoalsWorkspace.module.css";

/**
 * Renders clickable external links and downloadable document badges attached to a goal milestone.
 */
export default function MilestoneAttachmentsBar({ milestone, tr, indented = true }) {
  const links = Array.isArray(milestone?.links) ? milestone.links : [];
  const attachments = Array.isArray(milestone?.attachments)
    ? milestone.attachments
    : [];

  if (links.length === 0 && attachments.length === 0) return null;

  return (
    <div
      className={`${styles.milestoneResources} ${
        indented ? styles.milestoneResourcesIndented : ""
      }`}
    >
      {links.map((lnk, idx) => {
        const safeHref = toSafeExternalUrl(lnk.url);
        if (!safeHref) return null;
        return (
          <a
            key={`ms-lnk-${idx}`}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`${adminStyles.badge} ${adminStyles.badgeBlue} ${styles.resourceLinkChip}`}
            title={safeHref}
          >
            <Link2 size={11} />
            <span>{lnk.title || safeHref}</span>
            <ExternalLink size={10} />
          </a>
        );
      })}
      {attachments.map((att) => {
        const isExt = Boolean(att.isExternalLink);
        const targetHref = isExt
          ? att.externalUrl || null
          : att.documentId
            ? toSafeDownloadUrl(documentsApi.getDirectDownloadUrl(att.documentId))
            : null;
        return targetHref ? (
          <a
            key={att.id || att.documentId}
            href={targetHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`${adminStyles.badge} ${isExt ? adminStyles.badgeBlue : adminStyles.badgeGray} ${styles.resourceLinkChip}`}
            title={
              isExt
                ? tr("Open external document link", "Открыть внешнюю ссылку")
                : tr("Download document", "Скачать документ")
            }
          >
            {isExt ? <Link2 size={11} /> : <Paperclip size={11} />}
            <span>
              {att.title}
              {!isExt && att.fileSize ? ` (${att.fileSize})` : ""}
            </span>
            {isExt ? <ExternalLink size={10} /> : <Download size={10} />}
          </a>
        ) : (
          <span
            key={att.id || att.documentId}
            className={`${adminStyles.badge} ${adminStyles.badgeGray}`}
          >
            <Paperclip size={11} /> {att.title}
          </span>
        );
      })}
    </div>
  );
}
