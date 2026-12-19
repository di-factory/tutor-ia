# student-account-management Specification

## Purpose

Allows the platform owner to find and manage student account access using limited, auditable actions that preserve parent approval and student data protections.

## Requirements

### Requirement: Owner can search and inspect student accounts
The system SHALL allow an authenticated owner to search student accounts by student email and inspect account status, grade, parent-approval state, registration time, recent activity, and quota settings without exposing conversation text or provider credentials.

#### Scenario: Owner searches for a student
- **WHEN** an authenticated owner searches by a student email or a partial email match
- **THEN** the system returns only matching account summaries and excludes message contents and secrets

#### Scenario: Owner opens an account summary
- **WHEN** an authenticated owner views a student account
- **THEN** the system shows its operational status and approval state without allowing approval state to be changed from the Admin console

### Requirement: Owner can suspend and reactivate student access
The system SHALL allow an authenticated owner to suspend and reactivate a student account, immediately enforce the current status on protected student operations, and record each change in the audit history.

#### Scenario: Owner suspends an active student
- **WHEN** an authenticated owner suspends a student
- **THEN** the account is marked suspended, future sign-in and tutoring operations are denied, and the action is audited

#### Scenario: Owner reactivates a suspended student
- **WHEN** an authenticated owner reactivates a student
- **THEN** the account may sign in subject to the existing parent-approval and parent-connection requirements, and the action is audited

### Requirement: Owner can resend pending parent approval
The system SHALL allow an authenticated owner to resend the existing parent-approval email only for a student whose parent approval is still pending, without approving the account or changing its parent email.

#### Scenario: Approval is pending
- **WHEN** an authenticated owner requests an approval resend for a pending account
- **THEN** the system sends a fresh expiring approval link to the parent email already on record and audits the result

#### Scenario: Approval is already complete
- **WHEN** an authenticated owner requests an approval resend for an already approved account
- **THEN** the system refuses the resend and leaves the approval state unchanged

### Requirement: Student account data cannot be permanently deleted through Admin
The system SHALL NOT provide permanent student account deletion through the Admin console in this release.

#### Scenario: Owner views account actions
- **WHEN** an authenticated owner views available account actions
- **THEN** permanent deletion is not offered and no Admin request can erase the account or its associated records
