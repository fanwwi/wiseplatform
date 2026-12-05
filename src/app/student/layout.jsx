import StudentShell from "./components/StudentShell";

export const metadata = {
  title: "Student Workspace",
};

export default function StudentLayout({ children }) {
  return <StudentShell>{children}</StudentShell>;
}
