"use client";

import { WiseStateRoot } from "../admin/context/AdminContext";
import { LanguageProvider } from "../../i18n/LanguageContext";
import { AuthProvider } from "./AuthProvider";

export default function Providers({ children }) {
  return (
    <LanguageProvider>
      <AuthProvider>
        <WiseStateRoot>{children}</WiseStateRoot>
      </AuthProvider>
    </LanguageProvider>
  );
}
