# Tasks

## 1. Student Account Recovery

- [x] 1.1 Add additive persistence and account-store operations for hashed, expiring, single-use reset tokens; verify existing student records and sessions survive migration.
- [x] 1.2 Add generic recovery requests, parent-email reset delivery, one-time password changes, session revocation, and post-reset notices; verify approved, unapproved, unknown, expired, reused, and delivery-failure flows at the auth HTTP seam.
- [x] 1.3 Add recovery and reset screens to the student sign-in flow; verify the browser provides a clear request, completion, and error path.

## 2. Parent Access and Dashboard

- [x] 2.1 Add one-time parent email-link sign-in and parent sessions; verify generic responses, token expiry and reuse, and secure session creation at the auth HTTP seam.
- [x] 2.2 Add parent-scoped learning overview reads for approved students associated with the signed-in parent's email; verify multi-student results and denial for unrelated students without returning message text.
- [x] 2.3 Add the parent dashboard UI for student activity, topics, plans, and summaries; verify it only requests and displays the scoped read-only data.

## 3. Image Questions

- [x] 3.1 Add route-specific bounded image request parsing and validate one JPEG, PNG, or WebP image by decoded size and file signature; verify invalid, unsupported, multiple, and oversized attachments are rejected before the provider seam.
- [x] 3.2 Extend the tutoring/OpenAI interface to pass the current image only for that request and persist no image bytes; verify provider input and the stored conversation at the tutoring HTTP seam.
- [x] 3.3 Add image selection, size/type feedback, and re-upload behavior to the student conversation UI; verify successful and rejected submissions are shown clearly.

## 4. Session Summaries and Admin Template

- [x] 4.1 Add explicit session finish and immutable summary generation with required learning sections and a conditional safety note; verify success, retry after provider failure, and student ownership at the tutoring HTTP seam.
- [x] 4.2 Add authenticated Admin template read/update operations, required-section validation, bounded Markdown input, and audit entries that exclude template or student content; verify valid and invalid updates at the Admin HTTP seam.
- [x] 4.3 Add the Admin Markdown editor and safe preview, plus read-only student and parent summary views; verify required sections remain visible and HTML is not executed.

## 5. Study Plans

- [x] 5.1 Add student-owned goals, target dates, and AI-suggested weekly sessions; verify valid/invalid requests and plan ownership at the tutoring HTTP seam.
- [x] 5.2 Add plan edits and completion tracking, and include the read-only plan in parent overview data; verify student edits persist and parent edits are denied.
- [x] 5.3 Add student plan creation, editing, and check-off UI; verify the flow displays validation errors and updated completion state.

## 6. Study Reminders

- [x] 6.1 Add student email verification and per-student reminder day/time preferences in the Mexico City time zone; verify one-time verification and preference validation at the auth/tutoring HTTP seams.
- [x] 6.2 Add an injectable due-reminder scheduler with durable local-occurrence records and parent pause checks; verify parent-only delivery before student verification, delivery to both after verification, duplicate prevention, and pause/resume at the scheduler seam.
- [x] 6.3 Add student reminder controls and parent pause/resume controls; verify changes apply only to the associated student's future reminders.

## 7. App Integration and Documentation

- [x] 7.1 Wire the new modules, routes, email messages, and scheduler into the configured app lifecycle while keeping Admin-only mode and the synthetic demo isolated; verify app startup and shutdown with injected dependencies.
- [x] 7.2 Document new email flows, image limits, reminder configuration and time zone, and migration/rollback steps in the relevant local testing and product documentation; verify each documented local command matches the package scripts.

## 8. Integrated Verification

- [x] 8.1 Run the agreed focused seam tests and the configured build, lint, and format checks; fix failures caused by this change and confirm the existing OpenSpec tasks 1.3 and 4.9 remain untouched.
