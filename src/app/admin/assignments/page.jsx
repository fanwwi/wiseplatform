"use client";

import { Suspense } from "react";
import AdminAssignmentsWorkspace from "../../../components/assignments/AdminAssignmentsWorkspace/AdminAssignmentsWorkspace";

/**
 * Centralized Admin Assignments Workspace (/admin/assignments).
 * Strictly separates three primary tabs:
 *   1. Students       — student-facing assignments / homework
 *   2. Curator Tasks  — curator personal / operational tasks
 *   3. Mentor Tasks   — mentor personal / operational tasks
 */
export default function AdminAssignmentsPage() {
  return (
    <Suspense fallback={null}>
      <AdminAssignmentsWorkspace />
    </Suspense>
  );
}
