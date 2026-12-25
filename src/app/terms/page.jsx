import LegalDocumentPage from "../../components/legal/LegalDocumentPage";

export const metadata = {
  title: "Terms of Service",
  description:
    "Terms of Service for the WISE Admissions Management Platform governing Students, Curators, Mentors, and Administrators.",
};

export default function TermsPage() {
  return <LegalDocumentPage docKey="terms" />;
}
