# Background Event Idempotency Report

## Overview

In production on Render, periodic background reminder scans (`NotificationsService.runDeadlineReminders()` every 15 minutes) repeatedly logged Prisma `P2002` errors:

```text
prisma.processedBackgroundEvent.create()
Unique constraint failed on the fields: (idempotency_key)
```

immediately followed by:

```text
Skipping duplicate background event with key "..."
```

for keys such as:

- `escalation:deadline:{deadlineId}:{date}`
- `deadline:{deadlineId}:overdue:student:{date}`
- `deadline:{deadlineId}:overdue:curator:{curatorId}:{date}`

Duplicate execution was already prevented, but expected duplicate detection relied on triggering and catching a PostgreSQL unique constraint violation (`P2002`).

---

## Root Cause

1. **Single write location identified:** A repository-wide audit of `processedBackgroundEvent` and `BackgroundEventService` confirmed that `server/src/redis/background-event.service.ts` was the only production call site writing to `processed_background_events` (invoked by `NotificationsService.dispatch()` and `NotificationsService.runDeadlineRemindersLocked()`).
2. **Expected conflicts triggered Prisma error logging:** `BackgroundEventService.runOnce()` attempted an unconditional `prisma.processedBackgroundEvent.create(...)` and caught Prisma `P2002` to detect existing keys. Because `PrismaService` is configured with `log: ['error']` in production (`server/src/prisma/prisma.service.ts`), Prisma emitted full error logs and stack traces to stdout/stderr *before* rejecting the promise—even though `runOnce()` caught `P2002` immediately afterward.
3. **Why duplicates recurred routinely:** `runDeadlineRemindersLocked()` queries all uncompleted, non-archived deadlines with `currentDueAt <= horizon`, including already-overdue deadlines, on every 15-minute scheduler tick. Re-evaluating those deadlines naturally hits existing `idempotency_key` records and is expected control flow.
4. **Secondary edge case fixed:** Previously, the post-handler `status = COMPLETED` database update sat inside the same `try/catch` block as `handler()`. If that `COMPLETED` update failed due to a transient DB error *after* notifications/emails had already been sent, the `catch` block would overwrite the event to `FAILED`, making an already-executed side effect retryable.

---

## Fix Implemented

Updated `server/src/redis/background-event.service.ts`:

1. **Atomic conflict-free claiming (`createMany({ skipDuplicates: true })`):**
   - Replaced `prisma.processedBackgroundEvent.create()` with `prisma.processedBackgroundEvent.createMany({ data: [{ ... status: BackgroundEventStatus.PROCESSING ... }], skipDuplicates: true })`.
   - On PostgreSQL, Prisma compiles this to `INSERT INTO "processed_background_events" (...) VALUES (...) ON CONFLICT DO NOTHING`, backed by the existing `@unique` index on `idempotency_key`.
   - Because PostgreSQL resolves conflicts silently inside the statement, no unique constraint exception (`P2002`) is thrown and Prisma emits zero error logs for expected duplicates.
   - `created.count > 0` unambiguously indicates that the current worker newly inserted and claimed the row; `created.count === 0` indicates a row for `idempotencyKey` already exists.
   - Why `createMany({ skipDuplicates: true })` instead of `upsert`: Prisma `upsert` returns the record without distinguishing whether it inserted a new row or matched an existing `PROCESSING`/`COMPLETED` row, which would not safely isolate ownership under concurrency.

2. **Atomic retry reclamation for `FAILED` events:**
   - When `created.count === 0`, `runOnce()` executes a conditional `prisma.processedBackgroundEvent.updateMany({ where: { idempotencyKey, status: BackgroundEventStatus.FAILED }, data: { queueName, jobName, ..., status: BackgroundEventStatus.PROCESSING, errorMessage: null, payloadHash } })`.
   - Only when `retried.count > 0` does the worker reclaim ownership and execute `handler()`.
   - When both `created.count === 0` and `retried.count === 0`, the event is already `PROCESSING` or `COMPLETED`, so `runOnce()` logs at `DEBUG` level (`Skipping duplicate background event with key "..."`) and returns `{ skipped: true }`.

3. **Strict lifecycle separation & error handling:**
   - Events are always claimed in `PROCESSING` state (`processedAt: null`) before `handler()` runs, and marked `COMPLETED` (`processedAt: new Date()`, `errorMessage: null`) only after `handler()` resolves.
   - If `handler()` throws, `runOnce()` marks the row `FAILED` (saving `errorMessage` truncated to 1000 characters) and rethrows the original error. If writing the `FAILED` status itself fails, that database error is logged at `ERROR` level while preserving and rethrowing the original handler error.
   - If marking `COMPLETED` fails after `handler()` already succeeded, the database error is logged at `ERROR` level and rethrown *without* resetting the row to `FAILED`, preventing duplicate side effects on retry.
   - Any unexpected database error during `createMany` or `updateMany` is logged at `ERROR` level with stack trace and rethrown (never swallowed).

4. **Backward compatibility & database safety:**
   - All existing idempotency key formats (`escalation:deadline:{deadlineId}:{date}`, `deadline:{deadlineId}:overdue:student:{date}`, `deadline:{deadlineId}:overdue:curator:{curatorId}:{date}`, reminder intervals, meeting reminders, and inactivity reminders) remain unchanged.
   - No database schema changes, migrations, resets, deletions, or production data modifications were required.

---

## Concurrency Behavior

| Scenario | Database Mechanism | Outcome |
|---|---|---|
| Two workers attempt a brand-new `idempotencyKey` simultaneously | PostgreSQL unique index + `INSERT ... ON CONFLICT DO NOTHING` (`createMany({ skipDuplicates: true })`) | Exactly one worker receives `count: 1`, runs `handler()`, and marks `COMPLETED`. The second worker receives `count: 0`, sees `status = PROCESSING` in `updateMany` (`count: 0`), logs at `DEBUG`, and returns `{ skipped: true }`. |
| Duplicate run while event is `PROCESSING` or `COMPLETED` | `createMany({ skipDuplicates: true })` returns `count: 0`; `updateMany` with `where: { status: FAILED }` returns `count: 0` | Skipped cleanly at `DEBUG` level; `handler()` is not invoked; no Prisma errors logged. |
| Two workers concurrently retry a `FAILED` event | PostgreSQL row-level lock on `UPDATE ... WHERE idempotency_key = $1 AND status = 'FAILED'` | Exactly one worker transitions `FAILED -> PROCESSING` (`count: 1`) and runs `handler()`. The second worker blocks on the row lock until commit, then observes `status = PROCESSING` (`count: 0`) and returns `{ skipped: true }`. |
| Unexpected DB connectivity/write failure | Exception propagates out of Prisma query | Logged at `ERROR` level with stack trace and rethrown; `handler()` does not run on claim failure. |

---

## Files Changed

- `server/src/redis/background-event.service.ts` — Replaced `create()` + `P2002` catch with atomic `createMany({ skipDuplicates: true })` + conditional `updateMany`, separated handler vs status-persistence error handling, and ensured `DEBUG` vs `ERROR` logging discipline.
- `server/src/redis/background-event.service.spec.ts` — Added dedicated unit and integration-style tests for idempotency, concurrency, retries, side-effect deduplication, and unexpected DB errors.
- `server/src/modules/security-regression.spec.ts` — Updated `SEC-17` to assert the `createMany({ skipDuplicates: true })` claim path instead of mocked `P2002` rejections.

---

## Verification & Test Results

### New & Updated Test Coverage

`server/src/redis/background-event.service.spec.ts` verifies:

1. **First-time event processing:** Claims row in `PROCESSING` state (`processedAt: null`), executes handler once, transitions to `COMPLETED` with `processedAt` and `payloadHash` only after handler finishes, never calls `processedBackgroundEvent.create()`, and emits no error logs.
2. **Sequential duplicate event:** Second execution with the same key returns `{ skipped: true }`, invokes handler once, logs once at `DEBUG`, and emits zero `ERROR` logs or Prisma exceptions.
3. **Concurrent workers on the same key:** Two workers racing on an in-flight handler result in exactly 1 execution and 1 skip, with `COMPLETED` final state and zero errors.
4. **Failed processing & concurrent retry:** Handler error transitions row to `FAILED` with `errorMessage` and `processedAt: null`; two concurrent retry workers result in exactly 1 reclamation/execution, clearing `errorMessage` and setting `COMPLETED`; subsequent runs are skipped.
5. **Notification, email, and escalation deduplication:** End-to-end `NotificationsService.runDeadlineReminders()` across repeated scheduler ticks creates 1 `StudentIssue` (`OVERDUE_ESCALATION`), 2 notifications (student + curator), and 2 emails on tick 1, and 0 additional issues/notifications/emails on tick 2 with 3 `DEBUG` duplicate-skip logs and 0 errors, preserving exact idempotency key formats.
6. **Unexpected database errors:** Verifies `ERROR` logging and rethrow for DB failures during `createMany` (claim), `updateMany` (retry check), `COMPLETED` update (without flipping status to `FAILED`), and `FAILED` update (preserving the original handler error).

### Commands Executed (in `server/`)

| Command | Result |
|---|---|
| `npm test` | **PASS** — 16 test suites passed, 119 tests passed, 0 failed |
| `npm run typecheck` (`tsc --noEmit`) | **PASS** — Exit code 0, no TypeScript errors |
| `npm run build` (`nest build`) | **PASS** — Exit code 0, clean production build |
