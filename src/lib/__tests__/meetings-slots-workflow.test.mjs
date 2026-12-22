import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { mapMeeting } from "../apiMappers.js";
import {
  CURATED_TIMEZONES,
  formatShortTimezoneLabel,
  getTimezoneOptions,
} from "../timezoneUtils.js";

test("Curated timezone options include Central Asia and major US states", () => {
  const values = CURATED_TIMEZONES.map((t) => t.value);
  assert.ok(values.includes("Asia/Bishkek"));
  assert.ok(values.includes("Asia/Almaty"));
  assert.ok(values.includes("Asia/Tashkent"));
  assert.ok(values.includes("Asia/Dushanbe"));
  assert.ok(values.includes("America/New_York"));
  assert.ok(values.includes("America/Chicago"));
  assert.ok(values.includes("America/Los_Angeles"));

  const ruOptions = getTimezoneOptions([], "ru");
  const nyRu = ruOptions.find((o) => o.value === "America/New_York");
  assert.ok(nyRu.label.includes("Нью-Йорк"));
  assert.ok(nyRu.label.includes("Вашингтон"));
  assert.ok(nyRu.label.includes("Массачусетс"));
  assert.ok(nyRu.label.includes("Огайо"));

  const bishkekShort = formatShortTimezoneLabel("Asia/Bishkek", "ru");
  assert.ok(bishkekShort.includes("Бишкек"));
});

test("mapMeeting preserves slotId, slotTimezone, hostRole, and cancelledReason", () => {
  const mapped = mapMeeting({
    id: "m-1",
    title: "Essay Review",
    topic: "Common App draft",
    curatorId: "cur-1",
    curator: {
      id: "cur-1",
      userId: "u-cur-1",
      user: { fullName: "Elena Curator", timezone: "Asia/Bishkek" },
    },
    studentId: "stu-1",
    student: {
      id: "stu-1",
      userId: "u-stu-1",
      user: { fullName: "Amina Student", timezone: "Asia/Bishkek" },
    },
    scheduledStartAt: "2026-12-27T04:00:00.000Z",
    scheduledEndAt: "2026-12-27T05:00:00.000Z",
    durationMinutes: 60,
    status: "CANCELLED",
    cancelledReason: "Exam conflict",
    availabilitySlot: {
      id: "slot-1",
      timezone: "Asia/Bishkek",
    },
  });

  assert.equal(mapped.slotId, "slot-1");
  assert.equal(mapped.slotTimezone, "Asia/Bishkek");
  assert.equal(mapped.hostRole, "CURATOR");
  assert.equal(mapped.cancelledReason, "Exam conflict");
});

test("Student slot UI enforces Green Available and Red Booked styling & read-only student booking modal", () => {
  const panelCss = readFileSync(
    resolve(
      "src/components/meetings/components/StudentAvailableSlotsPanel/StudentAvailableSlotsPanel.module.css",
    ),
    "utf8",
  );
  assert.ok(panelCss.includes(".slotLineAvailable"));
  assert.ok(panelCss.includes("var(--wise-success-bg)"));
  assert.ok(panelCss.includes(".slotLineBooked"));
  assert.ok(panelCss.includes("var(--wise-danger-bg)"));

  const bookModal = readFileSync(
    resolve(
      "src/components/meetings/components/BookMeetingModal/BookMeetingModal.jsx",
    ),
    "utf8",
  );
  assert.ok(bookModal.includes("isDirectStudentSlotBooking"));
  assert.ok(bookModal.includes("readonlySlotCard"));

  const cancelModal = readFileSync(
    resolve(
      "src/components/meetings/components/CancelMeetingModal/CancelMeetingModal.jsx",
    ),
    "utf8",
  );
  assert.ok(cancelModal.includes("SIX_HOURS_MS"));
  assert.ok(cancelModal.includes("Cancellation Reason"));
  assert.ok(cancelModal.includes("Confirm Cancellation"));
  assert.ok(cancelModal.includes("Keep Meeting"));
});
