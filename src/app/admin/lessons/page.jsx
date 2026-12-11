"use client";

import AdminShell from "../components/AdminShell";
import LessonsWorkspace from "../../../components/learning/LessonsWorkspace";

export default function AdminLessonsPage() {
  return (
    <AdminShell>
      <LessonsWorkspace role="ADMIN" />
    </AdminShell>
  );
}
