# Spec Delta

## MODIFIED Requirements

### Requirement: Admin access is separate and restricted

The system SHALL provide a separate Admin identity and sign-in flow that grants access only to explicitly provisioned platform owners and never treats a student account as an Admin account. An explicit Admin-only runtime SHALL serve Admin pages and APIs without email or AI provider configuration, while student services remain unavailable.

#### Scenario: Student attempts to access Admin functions

- **WHEN** a signed-in student requests an Admin page or operation
- **THEN** the system denies access without revealing Admin data

#### Scenario: Unprovisioned visitor attempts Admin sign-in

- **WHEN** an identity that is not provisioned as a platform owner attempts to sign in
- **THEN** the system denies access and does not create an Admin account

#### Scenario: Owner starts Admin-only runtime

- **WHEN** the operator enables Admin-only mode and supplies a valid Admin MFA encryption key without email or AI provider configuration
- **THEN** the system serves the Admin console and its protected APIs while student registration, approval, and tutoring endpoints remain unavailable

#### Scenario: Admin-only runtime has an invalid encryption key

- **WHEN** the operator enables Admin-only mode with a missing or invalid Admin MFA encryption key
- **THEN** the system refuses to start Admin services and reports the required configuration

### Requirement: Admin sign-in requires a second factor

The system SHALL require a second factor for owner sign-in except where the development-only password sign-in requirement applies. It SHALL protect Admin sessions with same-site cookies and bounded expiration. It SHALL mark session cookies Secure outside development; development mode MAY omit Secure only when the server is bound to loopback.

#### Scenario: Owner completes sign-in

- **WHEN** a provisioned owner supplies valid credentials and a valid second factor in a runtime requiring MFA
- **THEN** the system creates an Admin session and grants access to the Admin console

#### Scenario: Owner supplies an invalid second factor

- **WHEN** a provisioned owner supplies an invalid or expired second factor in a runtime requiring MFA
- **THEN** the system denies Admin access and does not create an authenticated session

## ADDED Requirements

### Requirement: Admin-only development supports password sign-in

The system MAY accept only the provisioned owner’s email and password when `NODE_ENV=development` and `ADMIN_ONLY_MODE=true`. All other runtimes SHALL require MFA.

#### Scenario: Owner signs in during Admin-only development

- **WHEN** a provisioned owner supplies a valid email and password in Admin-only development mode without an authenticator code
- **THEN** the system creates an Admin session and the sign-in form asks only for email and password

#### Scenario: Password-only sign-in is disabled outside Admin-only development

- **WHEN** a provisioned owner signs in through a configured or production runtime without a valid second factor
- **THEN** the system denies Admin access and the sign-in form requires an authenticator code

## ADDED Requirements

### Requirement: Development MFA recovery preserves the owner account

The system SHALL allow an operator with local shell access to replace an Admin TOTP secret in explicit Admin-only development mode without changing the owner password or database contents.

#### Scenario: Owner resets MFA in development

- **WHEN** the operator invokes the development-only MFA reset command for a provisioned owner
- **THEN** the system replaces the TOTP secret, revokes existing Admin sessions, records the reset in the audit log, and prints a new authenticator setup URI

#### Scenario: MFA reset is attempted outside Admin-only development mode

- **WHEN** the operator invokes the development MFA reset command without both development mode and Admin-only mode enabled
- **THEN** the system refuses the reset and leaves the owner account unchanged

#### Scenario: Development reset selects the only active owner

- **WHEN** the operator runs the development MFA reset command without an email and exactly one active Admin owner exists
- **THEN** the system resets that owner’s MFA and prints the replacement authenticator URI
