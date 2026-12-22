# student-account-recovery Specification

## Purpose

Lets students regain account access through a password reset authorized by the parent email already confirmed during parent approval.

## Requirements

### Requirement: Student can request password recovery
The system SHALL accept a recovery request using the student email and send a one-time, expiring password reset link to the parent email of an approved account without revealing whether an account exists.

#### Scenario: Recovery is requested for an approved account
- **WHEN** a student requests password recovery using an approved account email
- **THEN** the system sends an expiring one-time reset link to the parent email and shows a generic confirmation

#### Scenario: Recovery is requested for an unknown or unapproved account
- **WHEN** a student requests password recovery using an unknown or unapproved account email
- **THEN** the system shows the same generic confirmation and sends no reset link

### Requirement: Recovery requests are throttled
The system SHALL limit each student email to five recovery requests per hour and keep the response generic when the limit is reached.

#### Scenario: Recovery request limit is reached
- **WHEN** a sixth recovery request for the same student email arrives within one hour
- **THEN** the system sends no email and returns the same generic confirmation

### Requirement: Parent-authorized reset changes the password
The system SHALL allow a valid reset link to set a new password once, revoke existing student sessions, and invalidate the reset link.

#### Scenario: Parent completes a valid reset
- **WHEN** the reset link recipient sets a valid new password before the link expires
- **THEN** the system changes the password, invalidates the link, revokes existing student sessions, and sends a notification to the student and parent emails

#### Scenario: Reset link is invalid, expired, or already used
- **WHEN** a password reset is submitted with an invalid, expired, or consumed link
- **THEN** the system leaves the password unchanged and asks the user to request a new link
