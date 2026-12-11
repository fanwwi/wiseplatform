"use client";

import CuratorShell from "../components/CuratorShell";
import LessonsWorkspace from "../../../components/learning/LessonsWorkspace";

export default function CuratorLessonsPage() {
  return (
    <CuratorShell>
      <LessonsWorkspace role="CURATOR" />
    </CuratorShell>
  );
}
