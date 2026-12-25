import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('googleCalendarApi supports returnPath, eligible-students, full settings payload, and disconnect removeSyncedEvents option', () => {
  const src = read('src/lib/services/googleCalendarApi.js');
  assert.match(src, /getStatus\(\)/);
  assert.match(src, /getEligibleStudents\(\)/);
  assert.match(src, /\/integrations\/google-calendar\/eligible-students/);
  assert.match(src, /getConnectUrl\(returnPath\)/);
  assert.match(src, /returnPath=\$\{encodeURIComponent\(returnPath\)\}/);
  assert.match(src, /updateSettings\(payload\)/);
  assert.match(src, /typeof payload === 'boolean'/);
  assert.match(src, /disconnect\(\{ removeSyncedEvents = false \} = \{\}\)/);
  assert.match(src, /removeSyncedEvents=true/);
  assert.match(src, /\/integrations\/google-calendar\/sync/);
});

test('Shared useGoogleCalendarConnection hook shares state across pages and cleans OAuth callback params', () => {
  const hook = read('src/components/google-calendar/useGoogleCalendarConnection.js');
  assert.match(hook, /useSyncExternalStore/);
  assert.match(hook, /googleCalendarApi\s*\.getStatus/);
  assert.match(hook, /googleCalendarApi\.getConnectUrl/);
  assert.match(hook, /googleCalendarApi\.syncNow/);
  assert.match(hook, /googleCalendarApi\.updateSettings/);
  assert.match(hook, /googleCalendarApi\.disconnect/);
  assert.match(hook, /searchParams\.delete\("calendar"\)/);
  assert.match(hook, /searchParams\.delete\("calendar_error"\)/);
  assert.doesNotMatch(hook, /localStorage/);
});

test('GoogleCalendarSettings implements all 7 states, Student Academic Events scope + student picker, color legend, reminders, and safe disconnect modal', () => {
  const src = read(
    'src/components/integrations/GoogleCalendarSettings/GoogleCalendarSettings.jsx',
  );
  const css = read(
    'src/components/integrations/GoogleCalendarSettings/GoogleCalendarSettings.module.css',
  );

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

  // Personal + Staff Student Academic Event categories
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
    'studentAssignments',
    'studentDeadlines',
    'studentExams',
    'studentApplications',
    'studentGoalsMilestones',
  ]) {
    assert.ok(src.includes(cat), `Missing category metadata: ${cat}`);
  }

  // Student sync scope controls & multi-select picker
  assert.match(src, /Student Academic Events/);
  assert.match(src, /Учебные события студентов/);
  assert.match(src, /ALL_AUTHORIZED/);
  assert.match(src, /SELECTED/);
  assert.match(src, /getEligibleStudents/);
  assert.match(src, /selectAllStudents/);
  assert.match(src, /clearSelectedStudents/);

  // Native Google Calendar reminders (popup & email, max 5)
  assert.match(src, /MAX_REMINDERS_PER_CATEGORY = 5/);
  assert.match(src, /value="popup"/);
  assert.match(src, /value="email"/);

  // Safe disconnect modal preserving existing events by default
  assert.match(src, /showDisconnectModal/);
  assert.match(src, /removeSyncedOnDisconnect/);
  assert.match(src, /preserved by default/i);

  // Zero token handling in frontend
  assert.doesNotMatch(src, /localStorage/);
  assert.doesNotMatch(src, /refreshToken/);

  // Theme tokens & narrow viewport support
  assert.match(css, /--wise-surface/);
  assert.match(css, /--wise-border/);
  assert.match(css, /@media \(max-width: 320px\)/);
});

test('Shared GoogleCalendarConnectPanel is mounted across Deadlines, Assignments (all roles), and Meetings, and Settings across all 4 role profiles', () => {
  const meetings = read('src/components/meetings/MeetingsWorkspace.jsx');
  const deadlines = read('src/components/deadlines/DeadlinesWorkspace.jsx');
  const card = read('src/components/meetings/GoogleCalendarConnectCard.jsx');
  const panel = read('src/components/google-calendar/GoogleCalendarConnectPanel.jsx');
  const adminAssignments = read(
    'src/components/assignments/AdminAssignmentsWorkspace/AdminAssignmentsWorkspace.jsx',
  );
  const staffAssignments = read(
    'src/components/assignments/StaffAssignmentsWorkspace/StaffAssignmentsWorkspace.jsx',
  );
  const studentAssignments = read('src/app/student/assignments/page.jsx');
  const studentProfile = read('src/app/student/profile/page.jsx');
  const curatorProfile = read('src/app/profile/curator/page.jsx');
  const mentorProfile = read('src/app/profile/mentor/page.jsx');
  const adminSettings = read('src/app/admin/settings/page.jsx');

  assert.match(card, /GoogleCalendarConnectPanel/);
  assert.match(meetings, /<GoogleCalendarConnectCard \/>/);
  assert.match(deadlines, /<GoogleCalendarConnectCard \/>/);
  assert.match(adminAssignments, /<GoogleCalendarConnectPanel returnPath="\/admin\/assignments" \/>/);
  assert.match(staffAssignments, /<GoogleCalendarConnectPanel returnPath=\{`\$\{basePath\}\/assignments`\} \/>/);
  assert.match(studentAssignments, /<GoogleCalendarConnectPanel returnPath="\/student\/assignments" \/>/);

  // Shared panel states, skeleton, and inline settings modal
  assert.match(panel, /useGoogleCalendarConnection/);
  assert.match(panel, /skeletonRow/);
  assert.match(panel, /showSettingsModal/);
  assert.match(panel, /Reconnect Google Calendar/);

  // Mounted in all 4 profile/settings pages
  assert.match(studentProfile, /<GoogleCalendarSettings returnPath="\/student\/profile" \/>/);
  assert.match(curatorProfile, /<GoogleCalendarSettings returnPath="\/profile\/curator" \/>/);
  assert.match(mentorProfile, /<GoogleCalendarSettings returnPath="\/profile\/mentor" \/>/);
  assert.match(adminSettings, /<GoogleCalendarSettings returnPath="\/admin\/settings" \/>/);
});

test('Global Dark Theme system prevents white flash, themes native controls/dropdowns/modals, and fixes hardcoded light styles', () => {
  const layout = read('src/app/layout.jsx');
  const globals = read('src/app/globals.css');
  const wiseSelectCss = read('src/components/common/WiseSelect.module.css');
  const countryCss = read('src/components/common/TargetCountryPicker.module.css');
  const legalCss = read('src/components/legal/LegalDocumentPage.module.css');
  const adminStudent = read('src/app/admin/students/[id]/page.jsx');
  const curatorStudent = read('src/app/curator/students/[id]/page.jsx');
  const charts = read(
    'src/components/statistics/components/StatisticsCharts/StatisticsCharts.jsx',
  );

  // Anti-white-flash script in RootLayout without DOM XSS sinks
  const themeInitScript = read('public/theme-init.js');
  assert.match(layout, /suppressHydrationWarning/);
  assert.match(layout, /\/theme-init\.js/);
  assert.match(themeInitScript, /wise_theme/);
  assert.match(themeInitScript, /data-theme/);

  // Semantic tokens & dark native options / time pickers / scrollbars
  assert.match(globals, /--bg-modal:/);
  assert.match(globals, /--bg-dropdown:/);
  assert.match(globals, /html\[data-theme="dark"\] select option/);
  assert.match(globals, /input\[type="datetime-local"\]::-webkit-calendar-picker-indicator/);
  assert.match(globals, /scrollbar-color:/);

  // Elevated dropdown backgrounds
  assert.match(wiseSelectCss, /var\(--bg-dropdown/);
  assert.match(countryCss, /var\(--bg-dropdown/);

  // Legal pages & dynamic student detail pages use theme variables instead of hardcoded light hexes
  assert.match(legalCss, /--surface:\s*var\(--wise-surface/);
  assert.match(legalCss, /\.sectionCard\s*\{[\s\S]*?background:\s*var\(--surface\);/);
  assert.doesNotMatch(adminStudent, /"#fef2f2"/);
  assert.doesNotMatch(adminStudent, /"#7d8ba0"/);
  assert.doesNotMatch(curatorStudent, /"#f5f3ff"/);
  assert.doesNotMatch(curatorStudent, /"#7d8ba0"/);

  // Statistics charts avoid dark low-contrast #991b1b
  assert.doesNotMatch(charts, /color="#991b1b"/);
});

test('Dark Mode button interaction states maintain high contrast and never turn white/light-pastel with white text', () => {
  const globals = read('src/app/globals.css');
  const meetingDetailsCss = read(
    'src/components/meetings/components/MeetingDetailsModal/MeetingDetailsModal.module.css',
  );
  const bookMeetingCss = read(
    'src/components/meetings/components/BookMeetingModal/BookMeetingModal.module.css',
  );
  const studentSlotsCss = read(
    'src/components/meetings/components/StudentAvailableSlotsPanel/StudentAvailableSlotsPanel.module.css',
  );
  const adminAssignmentsCss = read(
    'src/components/assignments/AdminAssignmentsWorkspace/AdminAssignmentsWorkspace.module.css',
  );
  const staffAssignmentsCss = read(
    'src/components/assignments/StaffAssignmentsWorkspace/StaffAssignmentsWorkspace.module.css',
  );
  const logoutCss = read('src/components/common/LogoutConfirmModal.module.css');
  const adminCss = read('src/app/admin/Admin.module.css');
  const curatorProfileCss = read('src/app/profile/curator/CuratorProfile.module.css');

  // High-contrast Dark Mode accent & solid semantic button tokens
  assert.match(globals, /--wise-accent:\s*#2563eb;/);
  assert.match(globals, /--wise-accent-hover:\s*#1d4ed8;/);
  assert.match(globals, /--wise-btn-success-bg:\s*#047857;/);
  assert.match(globals, /--wise-btn-danger-bg:\s*#dc2626;/);

  // Active meeting modal tab no longer uses --wise-navy (which flips to #f1f5f9 in Dark Mode)
  assert.doesNotMatch(meetingDetailsCss, /\.tabBtnActive[\s\S]*?background:\s*var\(--wise-navy\)/);
  assert.match(meetingDetailsCss, /\.tabBtnActive[\s\S]*?background:\s*var\(--wise-accent\)/);

  // Success-filled buttons use --wise-btn-success-bg instead of light mint --wise-success-text/--wise-success-dot
  assert.doesNotMatch(bookMeetingCss, /background:\s*var\(--wise-success-text\)/);
  assert.match(bookMeetingCss, /background:\s*var\(--wise-btn-success-bg/);
  assert.doesNotMatch(studentSlotsCss, /background:\s*var\(--wise-success-text\)/);
  assert.match(studentSlotsCss, /background:\s*var\(--wise-btn-success-bg/);
  assert.doesNotMatch(adminAssignmentsCss, /background:\s*var\(--wise-success-text\)/);
  assert.match(adminAssignmentsCss, /background:\s*var\(--wise-btn-success-bg/);
  assert.doesNotMatch(
    staffAssignmentsCss,
    /\.taskCheckBtnDone[\s\S]*?background:\s*var\(--wise-success-dot\)/,
  );
  assert.match(
    staffAssignmentsCss,
    /\.taskCheckBtnDone[\s\S]*?background:\s*var\(--wise-btn-success-bg/,
  );

  // Logout confirm button uses --wise-btn-danger-bg and no broken un-globalized html[data-theme="dark"] selector
  assert.doesNotMatch(logoutCss, /background:\s*var\(--wise-danger-text\)/);
  assert.doesNotMatch(logoutCss, /html\[data-theme="dark"\]/);
  assert.match(logoutCss, /background:\s*var\(--wise-btn-danger-bg/);

  // Admin & Curator Profile hover/active tabs use readable --blue-text
  assert.match(adminCss, /\.secondaryButton:hover[\s\S]*?color:\s*var\(--blue-text\)/);
  assert.match(curatorProfileCss, /--blue-text:\s*var\(--wise-accent-text/);
  assert.match(curatorProfileCss, /\.tabBtnActive[\s\S]*?color:\s*var\(--blue-text\)/);
});

test('Frontend syncNow handles skipped, skipReason, missing_calendar_scope, and unchanged counts honestly without false success banners', () => {
  const hook = read('src/components/google-calendar/useGoogleCalendarConnection.js');
  const panel = read('src/components/google-calendar/GoogleCalendarConnectPanel.jsx');
  const settings = read(
    'src/components/integrations/GoogleCalendarSettings/GoogleCalendarSettings.jsx',
  );
  assert.match(hook, /missing_calendar_scope/);
  assert.match(hook, /if \(res\?\.skipped\)/);
  assert.match(hook, /PAUSED/);
  assert.match(hook, /MISSING_CALENDAR_SCOPE/);
  assert.match(hook, /TOKEN_DECRYPT_FAILED/);
  assert.match(hook, /res\?\.syncStatus === "REAUTH_REQUIRED"/);
  assert.match(hook, /res\?\.unchanged/);

  // Admin global visibility & Curator/Mentor automatic assigned-student sync messaging
  assert.match(panel, /All platform students, meetings & staff tasks synced/);
  assert.match(settings, /Admin global calendar visibility/);
});
