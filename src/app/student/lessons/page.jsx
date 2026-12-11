"use client";

import { useState } from "react";
import Sidebar from "../dashboard/components/Sidebar";
import Header from "../dashboard/components/Header";
import styles from "../resources/Resources.module.css";
import LessonsWorkspace from "../../../components/learning/LessonsWorkspace";

export default function StudentLessonsPage() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={styles.dashboardLayout}>
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className={styles.mainArea}>
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <div className={styles.page}>
          <LessonsWorkspace role="STUDENT" />
        </div>
      </main>
    </div>
  );
}
