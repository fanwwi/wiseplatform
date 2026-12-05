"use client";

import { Suspense, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../providers/AuthProvider";
import { getHomeDashboardForRole, ROLES } from "../../admin/context/permissions";

export default function StudentShell({ children }) {
  return (
    <Suspense fallback={null}>
      <StudentShellGuard>{children}</StudentShellGuard>
    </Suspense>
  );
}

function StudentShellGuard({ children }) {
  const router = useRouter();
  const { user, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated || !user) {
      router.replace("/login");
      return;
    }
    if (user.role !== ROLES.STUDENT) {
      router.replace(getHomeDashboardForRole(user.role));
    }
  }, [isLoading, isAuthenticated, user, router]);

  if (isLoading || !isAuthenticated || !user || user.role !== ROLES.STUDENT) {
    return null;
  }

  return <>{children}</>;
}
