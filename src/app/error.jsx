"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";

export default function AppError({ error, reset }) {
  const { tr } = useLanguage();

  useEffect(() => {
    if (error) {
      console.error("Unhandled UI error:", error);
    }
  }, [error]);

  return (
    <div
      style={{
        minHeight: "70vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "24px",
        background: "var(--wise-bg, #f4f6fa)",
      }}
    >
      <div
        role="alert"
        style={{
          width: "100%",
          maxWidth: 480,
          background: "var(--wise-surface, #ffffff)",
          border: "1px solid var(--wise-border, #e2e8f0)",
          borderRadius: 16,
          padding: "28px 24px",
          boxShadow: "var(--wise-shadow-md, 0 10px 30px rgba(14, 28, 54, 0.06))",
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: "50%",
            background: "var(--wise-danger-bg, #fef2f2)",
            border: "1px solid var(--wise-danger-border, #fecaca)",
            color: "var(--wise-danger-text, #dc2626)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <AlertTriangle size={24} />
        </div>

        <h1
          style={{
            margin: 0,
            fontSize: 20,
            fontWeight: 700,
            color: "var(--wise-navy, #0e1c36)",
          }}
        >
          {tr("Something went wrong", "Что-то пошло не так")}
        </h1>

        <p
          style={{
            margin: 0,
            fontSize: 14,
            lineHeight: 1.55,
            color: "var(--wise-text-secondary, #334155)",
          }}
        >
          {tr(
            "An unexpected error occurred while loading this page. Your data is safe — please try refreshing the page or returning to the home page.",
            "При загрузке страницы произошла непредвиденная ошибка. Ваши данные в безопасности — попробуйте обновить страницу или вернуться на главную.",
          )}
        </p>

        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            justifyContent: "center",
            marginTop: 6,
          }}
        >
          <button
            type="button"
            onClick={() => reset?.()}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "9px 16px",
              borderRadius: 9,
              border: "none",
              background: "var(--wise-accent, #183666)",
              color: "#ffffff",
              fontSize: 13.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <RotateCcw size={15} />
            {tr("Try Again", "Попробовать снова")}
          </button>

          <Link
            href="/"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "9px 16px",
              borderRadius: 9,
              border: "1px solid var(--wise-border, #e2e8f0)",
              background: "var(--wise-surface-alt, #f8fafc)",
              color: "var(--wise-navy, #0e1c36)",
              fontSize: 13.5,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            <Home size={15} />
            {tr("Home Page", "На главную")}
          </Link>
        </div>
      </div>
    </div>
  );
}
