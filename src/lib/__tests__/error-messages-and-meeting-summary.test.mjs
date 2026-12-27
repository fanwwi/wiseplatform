import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  formatApiErrorMessage,
  getFriendlyErrorMessage,
} from "../errorMessages.js";
import { ApiError, apiClient } from "../apiClient.js";

test("formats raw and humanized meetingSummary maxLength errors into clean RU and EN messages", () => {
  const rawPayload = {
    statusCode: 400,
    error: "Bad Request",
    message: ["meetingSummary must be shorter than or equal to 20000 characters"],
  };

  const ruMsg = formatApiErrorMessage(rawPayload, { status: 400, lang: "ru" });
  assert.match(ruMsg, /Краткое резюме встречи/);
  assert.match(ruMsg, /20[\s\u00a0]000/);
  assert.ok(!ruMsg.includes("meetingSummary"));

  const enMsg = formatApiErrorMessage(rawPayload, { status: 400, lang: "en" });
  assert.equal(enMsg, "Meeting Summary must be at most 20,000 characters.");

  // Also handles already-humanized backend validation message when UI is in Russian
  const backendHumanized = {
    statusCode: 400,
    error: "VALIDATION_ERROR",
    message: "Meeting Summary must be at most 20,000 characters.",
  };
  const ruFromHumanized = formatApiErrorMessage(backendHumanized, {
    status: 400,
    lang: "ru",
  });
  assert.match(ruFromHumanized, /Краткое резюме встречи/);
  assert.match(ruFromHumanized, /20[\s\u00a0]000/);
});

test("replaces technical system errors, HTML error pages, raw JSON, and JS exceptions with friendly messages", () => {
  // Raw JSON string
  const jsonText = JSON.stringify({
    statusCode: 400,
    error: "Bad Request",
    message: ["email must be an email"],
  });
  assert.equal(
    formatApiErrorMessage(jsonText, { status: 400, lang: "ru" }),
    "Укажите корректный адрес электронной почты.",
  );

  // Nginx 502 HTML page
  const html502 = "<!DOCTYPE html><html><head><title>502 Bad Gateway</title></head><body>502</body></html>";
  const ru502 = formatApiErrorMessage(html502, { status: 502, lang: "ru" });
  assert.ok(!ru502.includes("<html"));
  assert.match(ru502, /временно недоступен/i);

  // Raw JS TypeError
  const jsErr = new TypeError("Cannot read properties of undefined (reading 'meetingSummary')");
  const ruJs = getFriendlyErrorMessage(jsErr, "", "ru");
  assert.ok(!ruJs.includes("TypeError"));
  assert.ok(!ruJs.includes("undefined"));

  // Raw HTTP route 404
  const route404 = formatApiErrorMessage("Cannot POST /api/v1/meetings/notes", {
    status: 404,
    lang: "ru",
  });
  assert.ok(!route404.includes("Cannot POST"));
  assert.match(route404, /не найдены/i);

  // UUID entity not found
  const uuidNotFound = formatApiErrorMessage(
    'Assignment "550e8400-e29b-41d4-a716-446655440000" not found.',
    { status: 404, lang: "ru" },
  );
  assert.ok(!uuidNotFound.includes("550e8400"));
  assert.equal(uuidNotFound, "Объект «Задание» не найден.");

  // Payload too large
  const tooLarge = formatApiErrorMessage("request entity too large", {
    status: 413,
    lang: "ru",
  });
  assert.match(tooLarge, /слишком велики/i);
});

test("apiClient produces friendly ApiError messages while preserving rawMessage and status", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          statusCode: 400,
          error: "Bad Request",
          message: ["meetingSummary must be shorter than or equal to 20000 characters"],
        }),
        {
          status: 400,
          headers: { "content-type": "application/json" },
        },
      );

    await assert.rejects(
      () => apiClient.patch("/meetings/m1/notes", { meetingSummary: "x" }),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, 400);
        assert.equal(
          err.message,
          "Meeting Summary must be at most 20,000 characters.",
        );
        assert.match(err.rawMessage, /meetingSummary/);
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("MeetingDetailsModal enforces 20,000-character limit and counter on meetingSummary", () => {
  const modalPath = path.resolve(
    process.cwd(),
    "src/components/meetings/components/MeetingDetailsModal/MeetingDetailsModal.jsx",
  );
  const src = fs.readFileSync(modalPath, "utf8");
  assert.match(src, /MEETING_SUMMARY_MAX_LENGTH\s*=\s*20000/);
  assert.match(src, /maxLength=\{MEETING_SUMMARY_MAX_LENGTH\}/);
});

test("NotificationCenterWorkspace assigns distinct high-contrast tones and standout reminder styles", () => {
  const workspacePath = path.resolve(
    process.cwd(),
    "src/components/notifications/NotificationCenterWorkspace.jsx",
  );
  const cssPath = path.resolve(
    process.cwd(),
    "src/components/notifications/NotificationCenterWorkspace.module.css",
  );
  const jsx = fs.readFileSync(workspacePath, "utf8");
  const css = fs.readFileSync(cssPath, "utf8");

  assert.match(jsx, /REMINDER_GOLD/);
  assert.match(jsx, /REMINDER_MAGENTA/);
  assert.match(jsx, /REMINDER_ORANGE/);
  assert.match(jsx, /id:\s*"reminders"/);
  assert.match(css, /\.itemToneReminderGold/);
  assert.match(css, /\.itemToneReminderMagenta/);
  assert.match(css, /\.itemToneReminderOrange/);
  assert.match(jsx, /openStaffReminderModal/);
  assert.match(jsx, /handleSendStaffReminder/);
  assert.match(jsx, /handleRemindFromNotification/);
});

test("Admin Dashboard shows >2-day inactive students with Remind redirect to notifications", () => {
  const dashPath = path.resolve(
    process.cwd(),
    "src/app/admin/dashboard/page.jsx",
  );
  const src = fs.readFileSync(dashPath, "utf8");
  assert.match(src, /inactiveStudents/);
  assert.match(src, /\/admin\/notifications\?/);
  assert.match(src, /Напомнить/);
});
