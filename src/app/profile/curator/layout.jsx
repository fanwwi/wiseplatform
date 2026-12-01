import CuratorShell from "../../curator/components/CuratorShell";

export const metadata = {
  title: "Curator Profile",
};

export default function CuratorProfileLayout({ children }) {
  return <CuratorShell>{children}</CuratorShell>;
}
