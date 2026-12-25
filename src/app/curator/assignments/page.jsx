"use client";

import { Suspense } from "react";
import StaffAssignmentsWorkspace from "../../../components/assignments/StaffAssignmentsWorkspace/StaffAssignmentsWorkspace";

/**
 * Curator Personal Assignments & My Tasks Workspace (/curator/assignments).
 * Strictly isolated to the authenticated curator's assigned students, authorized assignments,
 * assigned Student Requests, private meeting follow-ups, and personal tasks.
 */
export default function CuratorAssignmentsPage() {
  return (
    <Suspense fallback={null}>
      <StaffAssignmentsWorkspace role="CURATOR" />
    </Suspense>
  );
}
