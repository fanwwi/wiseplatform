"use client";

import { LanguageProvider } from "../../i18n/LanguageContext";
import { AuthProvider } from "./AuthProvider";
import { ToastProvider } from "./ToastProvider";

export default function Providers({ children }) {
  return (
    <LanguageProvider>
      <AuthProvider>
        <ToastProvider>{children}</ToastProvider>
      </AuthProvider>
    </LanguageProvider>
  );
}
