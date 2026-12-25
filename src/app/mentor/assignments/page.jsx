"use client";

import { Suspense } from "react";
import StaffAssignmentsWorkspace from "../../../components/assignments/StaffAssignmentsWorkspace/StaffAssignmentsWorkspace";

/**
 * Mentor Personal Assignments & My Tasks Workspace (/mentor/assignments).
 * Strictly isolated to the authenticated mentor's assigned students, authorized assignments,
 * assigned Student Requests, private meeting follow-ups, and personal tasks.
 */
export default function MentorAssignmentsPage() {
  return (
    <Suspense fallback={null}>
      <StaffAssignmentsWorkspace role="MENTOR" />
    </Suspense>
  );
}
