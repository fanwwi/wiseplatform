import LegalDocumentPage from "../../components/legal/LegalDocumentPage";

export const metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy for the WISE Admissions Management Platform detailing data protection, role-based isolation, Google Calendar API limited use, and user privacy rights.",
};

export default function PrivacyPolicyPage() {
  return <LegalDocumentPage docKey="privacy" />;
}
