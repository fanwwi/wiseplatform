"use client";

import { useState } from "react";
import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "../resources/Resources.module.css";
import MeetingsWorkspace from "../../../components/meetings/MeetingsWorkspace";

export default function StudentMeetingsPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <div className={styles.page}>
          <MeetingsWorkspace role="STUDENT" />
        </div>
      </main>
    </div>
  );
}
