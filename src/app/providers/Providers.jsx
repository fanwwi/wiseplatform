"use client";

import { WiseStateRoot } from "../admin/context/AdminContext";
import { LanguageProvider } from "../../i18n/LanguageContext";

export default function Providers({ children }) {
  return (
    <LanguageProvider>
      <WiseStateRoot>{children}</WiseStateRoot>
    </LanguageProvider>
  );
}
