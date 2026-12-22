# Tasks

## 1. Persistence and safe migrations

- [x] 1.1 Add versioned, transactional SQLite migrations for Admin identities/MFA/sessions, audit events, student suspension, quota overrides, global settings, and operational events; verify migration and rollback behavior against a copy of a populated database.
- [x] 1.2 Initialize the persisted default quota from `DAILY_QUESTION_LIMIT` or 10 only when no setting exists; verify restart persistence and that changing the environment afterward does not overwrite the saved setting.
- [x] 1.3 Add an out-of-band initial owner provisioning and recovery procedure without committing secrets; verify public registration cannot create an Admin and recovery requires MFA re-enrollment.

## 2. Owner authentication and audit

- [x] 2.1 Implement a separate owner credential store, TOTP enrollment/verification, throttled sign-in, and generic failure responses; verify student credentials cannot authenticate as Admin and invalid second factors never create sessions.
- [x] 2.2 Implement distinct secure Admin sessions with 30-minute idle and 8-hour absolute expiration and logout/revocation; verify expired or revoked sessions cannot call Admin APIs.
- [x] 2.3 Add server-side Admin authorization middleware and mount protected `/api/admin` routes; verify unauthenticated and student sessions receive no Admin data.
- [x] 2.4 Implement append-only audit recording and paginated history for privileged changes and security-relevant denials; verify audit rows omit secrets, request bodies, and conversation content.

## 3. Account management

- [x] 3.1 Add account search and summary endpoints/UI for student email, grade, approval, status, registration/activity, and effective quota; verify responses contain no conversation messages or provider credentials.
- [x] 3.2 Implement suspension/reactivation and enforce status at sign-in, session lookup, tutoring access, and before answer persistence; verify existing sessions lose access after suspension and parent approval remains required after reactivation.
- [x] 3.3 Add an audited resend-pending-approval action using the parent email already on record; verify approved accounts cannot receive a resend and the action never changes approval state or parent email.

## 4. Quota governance

- [x] 4.1 Resolve the effective limit from a student override or global setting in both usage status and reservation paths; verify the Mexico City reset window remains unchanged and current reservations are not rewritten.
- [x] 4.2 Implement validated global and per-student quota controls from 1 to 1,000, including clearing overrides; verify invalid values are rejected, subsequent usage checks use the new effective limit, and each change appears in audit history.
- [x] 4.3 Build Admin settings and account controls for daily quotas with clear effective-value display; verify displayed values match server-enforced values after save and after restart.

## 5. Operational analytics

- [x] 5.1 Instrument successful answers, provider failures, quota use/exhaustion, and registration/approval status events with student/time/grade/subject/topic metadata only; verify event storage does not contain student questions or tutor answers.
- [x] 5.2 Implement bounded analytics queries for 7/30/90-day and custom ranges capped at 365 days, daily aggregates, and at most 1,000 records; verify metrics and grade/subject/topic breakdowns against controlled event data.
- [x] 5.3 Implement analytics UI for registrations, approvals, active students, successful answers, quota consumption/exhaustion, and provider failures; verify unsupported or pre-instrumentation periods are labeled incomplete rather than shown as invented zeroes.

## 6. Integration and operations

- [x] 6.1 Add Admin navigation and pages under `/admin`, keeping the synthetic `/demo` server free of Admin routes and persistent data; verify demo mode continues to run without credentials or network services.
- [x] 6.2 Document owner provisioning, MFA, session policy, audit scope, quota bounds, analytics completeness, migrations, backup, restore, and rollback; verify documented commands against a non-production database copy.
- [x] 6.3 Verify the end-to-end owner flow: provisioning, MFA sign-in, account search, suspend/reactivate, approval resend, quota changes, analytics, audit review, session expiry, and denial of student/unauthenticated access.
- [x] 6.4 Verify existing student registration, parent approval, parent API-key connection, tutoring, history isolation, usage reset, and provider-failure behavior remain functional after migration.
