"use client";

import AdminShell from "../components/AdminShell";
import StatisticsWorkspace from "../../../components/statistics/StatisticsWorkspace";

export default function AdminStatisticsPage() {
  return (
    <AdminShell>
      <StatisticsWorkspace role="ADMIN" />
    </AdminShell>
  );
}
