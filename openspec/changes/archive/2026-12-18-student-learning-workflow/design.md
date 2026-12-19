# Design

## Context

The configured app uses a single-process Express server and SQLite database. Accounts, conversations, Admin settings, email delivery, and OpenAI completion already have separate modules. Student emails are not currently verified; parent approval is completed through an expiring link sent to the parent email. See `proposal.md` and the capability specs for the behavior contract.

## Goals / Non-Goals

**Goals:**
- Add cohesive student account recovery, parent access, and learning record modules behind small interfaces.
- Keep all student-owned records scoped by student identity, and parent reads scoped by the confirmed parent email association.
- Keep raw image data transient, parent dashboard data summary-only, and Admin audit records free of student learning content.
- Make email, clock, and AI completion dependencies injectable so the main flows can be exercised without external services.

**Non-Goals:**
- Change parent consent, account deletion, privacy retention, or launch decisions deferred to the existing OpenSpec tasks.
- Add generated standalone practice exercises, billing, teacher accounts, or school dashboards.
- Preserve uploaded image files or expose student conversation transcripts to parents or Admin.

## Decisions

### Keep the existing SQLite and email adapters

Add the new records to the existing SQLite database with additive migrations. Use Resend through the existing email adapter for reset links, parent sign-in links, student verification links, notifications, and reminders. Keep token values out of the database: persist only cryptographic hashes, use one-time expiring tokens, and revoke the corresponding token after success. Parent sign-in links create a parent session scoped to the email that requested the link; each parent read still checks that the student is approved and has that parent email on record.

Alternatives considered: introducing a separate parent account store or a hosted identity provider would add infrastructure and duplicate the existing email-link flow. Parent identity stays an email address proven by the existing approval link and subsequent one-time sign-in links.

### Add a learning-record module as the ownership seam

Create a module that owns saved session summaries, study plans, weekly study sessions, email verification state, and reminder preferences. Its interface takes a student ID for student operations and a verified parent email for parent reads or reminder controls. It returns summaries and learning metadata only; it does not offer a parent transcript read. Keep session messages in the existing conversation module.

Alternatives considered: placing each new data concern directly in route handlers would spread ownership checks and data rules across student, parent, and Admin routes. A dedicated module centralizes record ownership and gives routes a small, testable interface.

### Use an explicit finish action and store immutable summaries

Add a session-finish operation that requests a concise summary using the current global template and saves it once for that conversation. A failed generation leaves the conversation open for retry. Students and linked parents can read the stored Markdown; neither can edit it. Template updates affect only summaries created afterward.

Store the global template in the existing platform settings store with a built-in default. Add authenticated Admin read/update operations and a Markdown editor with preview. Reject templates missing the required section headings. Render a limited Markdown subset using DOM text nodes so template and generated content cannot inject HTML. Keep the fixed tutoring safety instructions separate from the owner-editable summary template.

Alternatives considered: regenerating old summaries after a template change could alter what families already saw; immutable saved summaries preserve a stable record. Arbitrary HTML preview creates an unnecessary execution surface.

### Send image questions as bounded JSON

Convert the selected image to a base64 data URL in the browser and include it with the question in the message request. Parse only the tutoring message route with a larger bounded JSON limit sufficient for one 5 MB image. Validate decoded size, declared media type, and file signature before calling the vision-capable model. Add the image only to the current provider input; persist the question text and a non-replayable attachment marker, never the image bytes.

Alternatives considered: multipart support would add a new parser dependency and an upload lifecycle. A bounded data URL keeps the request one-step and avoids filesystem or object-store retention. The parser limit is applied only to the message route to preserve the existing small limit elsewhere.

### Keep study plans student-editable and reminders data-driven

Generate a weekly plan from the student's goal, target date, grade, and learning context. Store the plan and its sessions as structured rows; allow the owning student to edit them and mark sessions complete. The linked parent dashboard reads this state without edit operations.

Store reminder days and local time per student, using `America/Mexico_City`. Verify student email with a hashed, one-use token before sending there; send the parent email while the student address is unverified. The parent can pause reminders per associated student. A scheduler in the configured server checks due reminders once per minute and records each scheduled local occurrence before delivery to avoid duplicate sends after process restarts. The scheduler receives the clock and email adapter as dependencies and is stopped when the app closes.

Alternatives considered: adding an external queue or scheduler is unnecessary for the current single-process deployment. A durable occurrence record keeps delivery state across restarts while the existing process is running the app.

### Keep account recovery parent-authorized

Issue a one-time reset link only for approved accounts and send it to the parent email associated with that account. A successful password change revokes existing student sessions and invalidates the link. Send notices to both stored student and parent addresses after the change; the student email is a notification destination only and does not authorize recovery.

Alternatives considered: sending the reset link to the unverified student address would allow an unconfirmed address to change a child account password. Requiring a separate parent password account would add a second credential system.

## Risks / Trade-offs

- [The configured SQLite server may be stopped when a reminder is due] → Persist each schedule and delivery occurrence, then resume future occurrences on restart; missed occurrences are not replayed.
- [A parent email link may be forwarded or intercepted] → Use short-lived, one-time tokens, hashed storage, rate-limited generic responses, secure HTTP-only sessions, and per-request parent-to-student association checks.
- [Image requests consume more memory and provider tokens] → Enforce a 5 MB decoded image limit, accept one image, apply a route-specific body limit, and avoid retaining image bytes.
- [AI output may omit required sections or include unsafe Markdown] → Validate the required headings and size before saving; render only supported Markdown constructs as text-safe DOM nodes.
- [The summary template is owner-authored but can still contain misleading directions] → Constrain its size and required structure, keep tutoring and safety instructions outside it, and use it only for summary generation.
- [Email delivery can fail after a password change] → Do not undo the password change; report delivery failure through operational logging and allow the student or parent to request recovery again if necessary.
- [This change adds tables and a student email column to an existing database] → Use additive, versioned migrations and verify that existing account, conversation, and Admin records remain readable.

## Migration Plan

1. Additive database migration creates the new token, parent-session, learning-record, and reminder tables and adds student email-verification state.
2. Deploy the updated server and browser assets. Existing accounts continue to work; student email addresses begin unverified and can be verified from the reminder settings.
3. Start the reminder scheduler only when the fully configured account app starts. Admin-only mode and the synthetic demo do not start it.
4. Rollback by stopping the new server version and restoring the database backup taken before deployment. The migration does not remove existing data; new feature records remain unused by the prior version.

## Open Questions

None. The first release uses the Mexico City time zone and the agreed email-link access and reminder rules.
