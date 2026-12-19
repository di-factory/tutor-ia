# platform-admin-access Specification

## Purpose

Provides a separate, owner-only access boundary for operating the tutoring platform and a traceable record of privileged actions.

## Requirements

### Requirement: Admin access is separate and restricted
The system SHALL provide a separate Admin identity and sign-in flow that grants access only to explicitly provisioned platform owners and never treats a student account as an Admin account.

#### Scenario: Student attempts to access Admin functions
- **WHEN** a signed-in student requests an Admin page or operation
- **THEN** the system denies access without revealing Admin data

#### Scenario: Unprovisioned visitor attempts Admin sign-in
- **WHEN** an identity that is not provisioned as a platform owner attempts to sign in
- **THEN** the system denies access and does not create an Admin account

### Requirement: Admin sign-in requires a second factor
The system SHALL require a second factor for owner sign-in and SHALL protect Admin sessions with secure, same-site cookies and bounded expiration.

#### Scenario: Owner completes sign-in
- **WHEN** a provisioned owner supplies valid credentials and a valid second factor
- **THEN** the system creates an Admin session and grants access to the Admin console

#### Scenario: Owner supplies an invalid second factor
- **WHEN** a provisioned owner supplies an invalid or expired second factor
- **THEN** the system denies Admin access and does not create an authenticated session

### Requirement: Admin actions are auditable
The system SHALL record successful and denied privileged operations with actor, action, target when applicable, time, outcome, and a minimal change summary, while excluding passwords, second-factor secrets, provider keys, and conversation content.

#### Scenario: Owner changes a student setting
- **WHEN** an Admin operation changes a student's status or quota
- **THEN** the system records the actor, target, operation, time, outcome, and changed setting values without recording message text or secrets

#### Scenario: Admin operation is denied
- **WHEN** an unauthenticated or unauthorized request attempts a privileged operation
- **THEN** the system denies the operation and records a security-relevant denial without exposing protected data

### Requirement: Admin can review audit history
The system SHALL allow an authenticated owner to review a paginated, time-ordered audit history of Admin actions without exposing credentials or student conversation contents.

#### Scenario: Owner reviews recent actions
- **WHEN** an authenticated owner requests audit history
- **THEN** the system returns a bounded page of records ordered newest first with actor, action, target, time, outcome, and safe change summary
