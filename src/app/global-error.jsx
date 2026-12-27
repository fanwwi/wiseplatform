"use client";

import { useEffect } from "react";
import { getActiveUiLanguage } from "../lib/errorMessages";

export default function GlobalError({ error, reset }) {
  const isRu = getActiveUiLanguage() === "ru";

  useEffect(() => {
    if (error) {
      console.error("Unhandled global application error:", error);
    }
  }, [error]);

  return (
    <html lang={isRu ? "ru" : "en"}>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          background: "#f4f6fa",
          fontFamily: "'Noto Sans', system-ui, -apple-system, sans-serif",
          color: "#1e293b",
        }}
      >
        <div
          role="alert"
          style={{
            width: "100%",
            maxWidth: 460,
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: 16,
            padding: "28px 24px",
            boxShadow: "0 10px 30px rgba(14, 28, 54, 0.06)",
            textAlign: "center",
          }}
        >
          <h1 style={{ margin: "0 0 10px", fontSize: 20, fontWeight: 700, color: "#0e1c36" }}>
            {isRu ? "Что-то пошло не так" : "Something went wrong"}
          </h1>
          <p style={{ margin: "0 0 20px", fontSize: 14, lineHeight: 1.55, color: "#334155" }}>
            {isRu
              ? "Произошла непредвиденная ошибка приложения. Пожалуйста, обновите страницу и попробуйте снова."
              : "An unexpected application error occurred. Please refresh the page and try again."}
          </p>
          <button
            type="button"
            onClick={() => (reset ? reset() : window.location.reload())}
            style={{
              padding: "9px 18px",
              borderRadius: 9,
              border: "none",
              background: "#183666",
              color: "#ffffff",
              fontSize: 13.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {isRu ? "Обновить страницу" : "Refresh Page"}
          </button>
        </div>
      </body>
    </html>
  );
}
