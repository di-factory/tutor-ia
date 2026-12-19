# Design

## Context

See proposal.md for motivation and specs for the behavior contract. The configured app uses Express and several SQLite-backed modules sharing one database file. Student authentication is cookie-based; there is no Admin identity, account suspension state, audit store, or persisted application settings. Daily usage currently receives a fixed limit when the process starts, and provider outcomes are not retained with grade/subject/topic metadata. The synthetic showcase is deliberately in-memory and separate from the configured app.

## Goals / Non-Goals

**Goals:** Add a server-enforced owner boundary; make account actions and settings durable and auditable; capture enough metadata for useful operational analytics; preserve the current student approval, parent connection, and daily reset behavior.

**Non-Goals:** Multi-tenant school roles, public Admin enrollment, billing, transcript inspection, parent approval bypass, conversation deletion, or editing deployment secrets in the UI.

## Decisions

- **Use a distinct Admin identity and session.** Store owner credentials separately from student rows, provision the initial owner through a one-time setup/bootstrap secret supplied outside source control, and require TOTP-based second-factor enrollment before Admin access. Use a separate session cookie namespace and server-side session store; apply rate limits and generic sign-in errors. Do not reuse student login, infer Admin from email domain, or expose public Admin registration. A single owner account is the v1 role model; owner invitation and recovery processes need explicit audited operations if introduced later.
- **Enforce authorization in middleware and service boundaries.** Mount Admin APIs under `/api/admin` and the UI under `/admin`; all protected operations must verify an active Admin session server-side. Recheck student account status during student authentication and tutoring operations so suspension takes effect promptly, including existing sessions. Keep the demo server free of Admin routes and persistent owner credentials.
- **Treat SQLite schema evolution as a migration.** Add explicit, versioned migrations for Admin credentials, MFA state, sessions, audit events, student suspension, per-student quota overrides, global settings, and aggregate event metadata. Apply migrations transactionally before serving the configured app. Preserve existing students, sessions where safe, conversations, approvals, and usage reservations; fail startup with a clear error if a migration cannot complete. Do not silently recreate or reset the database.
- **Resolve effective quota at request time.** Move the global default into persisted settings while retaining `DAILY_QUESTION_LIMIT` as the first-run default/bootstrap value. Resolve a student's override before the global setting for both status and reservation, using the existing Mexico City window. Validate a bounded positive integer and make a setting change affect subsequent checks; do not retroactively rewrite prior reservations.
- **Record minimal operational events at their source.** Extend the tutoring flow to record completion/failure, usage exhaustion, and relevant grade/subject/topic metadata without copying question or answer text. Define active-student and trend windows explicitly in the UI/API (for example, daily buckets and a fixed set of selectable ranges); avoid querying messages or returning transcript bodies for Admin analytics. Existing history cannot be reliably reconstructed as provider outcomes, so mark pre-instrumentation periods as incomplete instead of fabricating metrics.
- **Keep audit history append-only through application behavior.** Store actor, event type, target identifier, timestamp, outcome, and structured before/after values only for the setting or status being changed. Never store passwords, TOTP secrets, API keys, request bodies, or conversation text. Audit both successful mutations and security-relevant denials; use pagination and bounded filters.
- **Keep settings narrowly operational.** Expose only the default and per-student daily question limits in v1. Parent approval policy, provider/model selection, email delivery configuration, encryption keys, and pricing remain outside the Admin console because changing those safely requires distinct product and operational decisions.
- **Bound operational controls and Admin sessions.** Accept daily question limits from 1 through 1,000 inclusive. Expire Admin sessions after 30 minutes of inactivity and after 8 hours absolute; require reauthentication and second-factor verification after expiration.

## Risks / Trade-offs

- [A single owner account creates lockout risk] → Provide a documented out-of-band recovery/bootstrap procedure that does not create a public reset route; record recovery use and require MFA re-enrollment.
- [MFA and custom Admin sessions add security-sensitive code] → Use established cryptographic primitives, secure cookies, session rotation/expiry, attempt throttling, and focused security review before deployment.
- [Legacy records lack analytics metadata] → Show the earliest complete-data date and mark prior ranges as incomplete.
- [SQLite schema changes can make existing data inaccessible if interrupted] → Use transactional, versioned migrations, take a pre-migration backup, and verify rollback/restore on a copy before deployment.
- [Suspension may race with an already-running model request] → Check status immediately before reserving usage and before persisting the answer; document that an in-flight provider call may not be cancellable.
- [The configured default and environment value may diverge] → Treat the environment value only as initial default when no persisted setting exists; show the effective persisted value in Admin and document that later environment changes do not overwrite it.

## Migration Plan

1. Back up the configured SQLite database and test migrations against a copy containing representative existing student, approval, conversation, and usage data.
2. Apply versioned migrations before starting the configured service; initialize the persisted global limit from `DAILY_QUESTION_LIMIT` or the current default of 10 when unset.
3. Provision the owner and MFA enrollment out of band, verify Admin access, then verify student sign-in, approval enforcement, parent connection, usage status, and tutoring remain intact.
4. Release the Admin console with an explicit analytics completeness start date. For rollback, stop the service, restore the pre-migration database backup and prior application version together; do not run an older binary against a migrated database unless backward compatibility is verified.

## Open Questions

None. Define active students as distinct approved, non-suspended student accounts with at least one successful tutor answer in the selected period. Support analytics ranges of 7, 30, and 90 days plus a custom range capped at 365 days; aggregate daily and bound each response to 1,000 records.
