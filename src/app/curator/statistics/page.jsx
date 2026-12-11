"use client";

import CuratorShell from "../components/CuratorShell";
import StatisticsWorkspace from "../../../components/statistics/StatisticsWorkspace";

export default function CuratorStatisticsPage() {
  return (
    <CuratorShell>
      <StatisticsWorkspace role="CURATOR" />
    </CuratorShell>
  );
}
