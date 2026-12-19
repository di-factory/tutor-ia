# Proposal

## Why

Students can currently sign in, ask text questions, and revisit conversations, but the product does not yet support the follow-through families need for everyday study. This change completes the student learning workflow with image-based questions, account recovery, session summaries, parent visibility, study plans, and reminders.

## What Changes

- Let a student attach one JPEG, PNG, or WebP photo (up to 5 MB) to a tutoring question; process it for that request and discard the original after the response.
- Add password recovery that sends a one-time reset link to the approved account's parent email and notifies the student and parent after a successful reset.
- Let a student finish a tutoring session to create a saved Markdown summary using an admin-editable global template. Students and parents can read summaries; they cannot edit them.
- Add parent email-link sign-in and a dashboard for all approved students linked to that parent email. Show study activity, subjects/topics, and summaries only, never conversation text.
- Let students create a goal and target date, receive a suggested weekly plan, and check off completed study sessions.
- Send scheduled study reminder emails to the parent and to a student only after the student email is verified. Let parents pause reminders for each student. Use the Mexico City time zone.
- Extend Admin settings with a safe Markdown editor and preview for the global summary template. Preserve required learning and safety sections; template edits apply to future summaries only.

## Capabilities

### New Capabilities

- `student-image-questions`: Accept and process bounded image attachments with tutoring questions.
- `student-account-recovery`: Recover a student's password through a one-time link sent to the approved parent email.
- `session-summaries`: Generate and save read-only session summaries from an admin-managed Markdown template.
- `parent-learning-dashboard`: Give parents email-link access to approved students' learning activity and summaries.
- `study-planning`: Create student-owned study goals, weekly plans, and completion progress.
- `study-reminders`: Schedule, verify recipients for, and pause study reminder emails.

### Modified Capabilities

None. Existing durable specifications cover Admin access and account operations; this change adds student and parent-facing behavior in new capability specs.

## Impact

- Extends account, conversation, tutoring, Admin settings, email, database migration, and browser UI modules.
- Adds persistent records for reset tokens, parent sessions, verified student email, summaries, plans, and reminder preferences/schedules.
- Uses the existing Resend adapter for email and the existing OpenAI Responses API integration for image questions, plan suggestions, and summaries.
- Requires bounded in-memory image handling and safe Markdown rendering; raw uploaded images are not retained.
- Adds routes and UI for student account recovery, session completion, plans, parent dashboard access, and Admin summary-template settings.
