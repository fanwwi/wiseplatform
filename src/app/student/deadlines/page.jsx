"use client";

import { useState } from "react";
import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "../resources/Resources.module.css";
import DeadlinesWorkspace from "../../../components/deadlines/DeadlinesWorkspace";

export default function StudentDeadlinesPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <div className={styles.page}>
          <DeadlinesWorkspace role="STUDENT" />
        </div>
      </main>
    </div>
  );
}
