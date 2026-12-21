"use client";

import { useState } from "react";
import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "./Messages.module.css";
import NotificationCenterWorkspace from "../../../components/notifications/NotificationCenterWorkspace";

export default function StudentMessagesPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <div className={styles.page}>
          <NotificationCenterWorkspace role="STUDENT" />
        </div>
      </main>
    </div>
  );
}
