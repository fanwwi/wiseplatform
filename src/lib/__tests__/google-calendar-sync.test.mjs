import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('googleCalendarApi supports returnPath, full settings payload, and disconnect removeSyncedEvents option', () => {
  const src = read('src/lib/services/googleCalendarApi.js');
  assert.match(src, /getStatus\(\)/);
  assert.match(src, /getConnectUrl\(returnPath\)/);
  assert.match(src, /returnPath=\$\{encodeURIComponent\(returnPath\)\}/);
  assert.match(src, /updateSettings\(payload\)/);
  assert.match(src, /typeof payload === 'boolean'/);
  assert.match(src, /disconnect\(\{ removeSyncedEvents = false \} = \{\}\)/);
  assert.match(src, /removeSyncedEvents=true/);
  assert.match(src, /\/integrations\/google-calendar\/sync/);
});

test('GoogleCalendarSettings implements all 7 connection states, role categories, native reminders, and safe disconnect modal', () => {
  const src = read(
    'src/components/integrations/GoogleCalendarSettings/GoogleCalendarSettings.jsx',
  );
  const css = read(
    'src/components/integrations/GoogleCalendarSettings/GoogleCalendarSettings.module.css',
  );

  // All 7 UI states represented
  for (const state of [
    'DISCONNECTED',
    'CONNECTING',
    'CONNECTED',
    'SYNCING',
    'PAUSED',
    'REAUTH_REQUIRED',
    'PARTIAL_ERROR',
  ]) {
    assert.ok(src.includes(state), `Missing UI state: ${state}`);
  }

  // Category toggles driven by backend-enforced allowedCategories
  assert.match(src, /status\?\.allowedCategories/);
  for (const cat of [
    'assignments',
    'personalTasks',
    'studentRequests',
    'meetingFollowUps',
    'meetings',
    'exams',
    'applications',
    'documents',
    'goalsMilestones',
  ]) {
    assert.ok(src.includes(cat), `Missing category metadata: ${cat}`);
  }

  // Native Google Calendar reminders (popup & email, max 5)
  assert.match(src, /MAX_REMINDERS_PER_CATEGORY = 5/);
  assert.match(src, /value="popup"/);
  assert.match(src, /value="email"/);

  // Safe disconnect modal preserving existing events by default
  assert.match(src, /showDisconnectModal/);
  assert.match(src, /removeSyncedOnDisconnect/);
  assert.match(src, /preserved by default/i);

  // Admin personal scope clarification
  assert.match(src, /user\?\.role === "ADMIN"/);

  // Zero token handling in frontend
  assert.doesNotMatch(src, /localStorage/);
  assert.doesNotMatch(src, /refreshToken/);

  // Theme tokens & narrow viewport support
  assert.match(css, /--wise-surface/);
  assert.match(css, /--wise-border/);
  assert.match(css, /@media \(max-width: 320px\)/);
});

test('GoogleCalendarSettings is mounted in Student, Curator, Mentor, and Admin profile/settings pages', () => {
  const studentProfile = read('src/app/student/profile/page.jsx');
  const curatorProfile = read('src/app/profile/curator/page.jsx');
  const mentorProfile = read('src/app/profile/mentor/page.jsx');
  const adminSettings = read('src/app/admin/settings/page.jsx');

  assert.match(
    studentProfile,
    /<GoogleCalendarSettings returnPath="\/student\/profile" \/>/,
  );
  assert.match(
    curatorProfile,
    /<GoogleCalendarSettings returnPath="\/profile\/curator" \/>/,
  );
  assert.match(
    mentorProfile,
    /<GoogleCalendarSettings returnPath="\/profile\/mentor" \/>/,
  );
  assert.match(
    adminSettings,
    /<GoogleCalendarSettings returnPath="\/admin\/settings" \/>/,
  );
});

test('WISE Meetings and Deadlines calendar views show subtle Google Calendar status bar with settings link', () => {
  const meetings = read('src/components/meetings/MeetingsWorkspace.jsx');
  const deadlines = read('src/components/deadlines/DeadlinesWorkspace.jsx');
  const card = read('src/components/meetings/GoogleCalendarConnectCard.jsx');

  assert.match(meetings, /<GoogleCalendarConnectCard \/>/);
  assert.match(deadlines, /<GoogleCalendarConnectCard \/>/);
  assert.match(card, /getSettingsHrefForRole/);
  assert.match(card, /REAUTH_REQUIRED/);
  assert.match(card, /PARTIAL_ERROR/);
  assert.match(card, /PAUSED/);
});
