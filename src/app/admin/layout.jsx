import { AdminProvider } from "./context/AdminContext";
import AdminShell from "./components/AdminShell";

export const metadata = {
  title: "Admin Panel",
};

export default function AdminLayout({ children }) {
  return (
    <AdminProvider>
      <AdminShell>{children}</AdminShell>
    </AdminProvider>
  );
}
