"use client";

import GoogleCalendarConnectPanel from "../google-calendar/GoogleCalendarConnectPanel";

/**
 * Thin compatibility wrapper around the shared GoogleCalendarConnectPanel so
 * Meetings, Deadlines, and Assignments all share one unified OAuth connection state.
 */
export default function GoogleCalendarConnectCard({ returnPath }) {
  return <GoogleCalendarConnectPanel returnPath={returnPath} />;
}
