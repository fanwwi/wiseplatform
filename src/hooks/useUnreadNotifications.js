"use client";

import { useEffect, useState } from "react";
import { notificationsApi } from "../lib/services/notificationsApi";

/**
 * Tracks the authenticated user's unread notifications count and listens
 * for `wise:notifications-updated` window events triggered across workspaces.
 */
export function useUnreadNotifications({ enabled, resetKey } = {}) {
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    let active = true;
    const fetchUnread = async () => {
      try {
        const count = await notificationsApi.getUnreadCount();
        if (active && typeof count === "number") {
          setUnreadCount(count);
        }
      } catch (err) {
        if (err?.name !== "AbortError" && active) {
          // Non-fatal badge poll error: preserve the last known unread count.
          setUnreadCount((prev) => prev);
        }
      }
    };

    fetchUnread();

    const handleUpdated = (event) => {
      if (typeof event?.detail?.unreadCount === "number") {
        setUnreadCount(event.detail.unreadCount);
      } else {
        fetchUnread();
      }
    };

    window.addEventListener("wise:notifications-updated", handleUpdated);
    return () => {
      active = false;
      window.removeEventListener("wise:notifications-updated", handleUpdated);
    };
  }, [enabled, resetKey]);

  return unreadCount;
}
