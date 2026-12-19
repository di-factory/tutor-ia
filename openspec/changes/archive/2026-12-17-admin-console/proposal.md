# Proposal

## Why

The product has no owner-facing way to understand activity, manage student access, or adjust the daily allowance without changing deployment configuration or database state. A restricted Admin console will make the product demonstrable and operable while keeping student conversations and provider credentials private.

## What Changes

- Add a separate owner-only Admin sign-in and protected console, distinct from student accounts.
- Provide operational analytics using counts and breakdowns for registrations, approval state, active students, successful tutoring answers, quota use and exhaustion, and provider failures, including grade, subject, and topic where available.
- Provide student account search and status views with suspend/reactivate, resend of pending parent-approval email, and per-student daily quota overrides.
- Provide a global default daily question limit and an auditable history of privileged Admin actions and settings changes.
- Exclude transcript/message contents, parent API keys, permanent student deletion, payment/pricing controls, parent-approval bypasses, and infrastructure secrets from this release.

## Capabilities

### New Capabilities

- `platform-admin-access`: Owner-only authentication, protected Admin sessions, and audit records for privileged actions.
- `student-account-management`: Search and manage student account status and supported account actions.
- `platform-operations`: Configure daily usage limits and view privacy-preserving operational analytics.

### Modified Capabilities

None. Existing student access and tutoring requirements remain unchanged; Admin functionality is additive.

## Impact

Expected changes to the Node/Express app, SQLite persistence, server configuration, and Admin UI. The existing global limit currently comes from `DAILY_QUESTION_LIMIT`; student accounts have no status field beyond parent approval; usage records do not retain subject/topic or provider outcome; and no Admin identity or audit log exists. The design must introduce safe migrations and a bootstrap path for the initial owner without putting credentials in source control. Real-student use remains subject to the separate privacy and launch review already tracked by the initial access change.
