"use client";

import { LanguageProvider } from "../../i18n/LanguageContext";
import { ThemeProvider } from "../../i18n/ThemeContext";
import { AuthProvider } from "./AuthProvider";
import { ToastProvider } from "./ToastProvider";

export default function Providers({ children }) {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
