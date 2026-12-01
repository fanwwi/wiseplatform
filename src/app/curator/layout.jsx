import CuratorShell from "./components/CuratorShell";

export const metadata = {
  title: "Curator Workspace",
};

export default function CuratorLayout({ children }) {
  return <CuratorShell>{children}</CuratorShell>;
}
