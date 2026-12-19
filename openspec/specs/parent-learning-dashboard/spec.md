# parent-learning-dashboard Specification

## Purpose

Gives a parent a private, read-only view of learning progress for approved students associated with the parent's confirmed email address.

## Requirements

### Requirement: Parent can request email-link sign-in
The system SHALL let a parent request a one-time sign-in link by email without revealing whether the address is associated with an approved student.

#### Scenario: Parent requests access for an associated email
- **WHEN** a parent requests dashboard access using an email associated with one or more approved students
- **THEN** the system sends an expiring one-time sign-in link and shows a generic confirmation

#### Scenario: Parent requests access for an unassociated email
- **WHEN** a parent requests dashboard access using an email with no approved students
- **THEN** the system shows the same generic confirmation and sends no link

### Requirement: Parent sign-in requests are throttled
The system SHALL limit each parent email to five sign-in requests per hour and keep the response generic when the limit is reached.

#### Scenario: Parent sign-in request limit is reached
- **WHEN** a sixth sign-in request for the same parent email arrives within one hour
- **THEN** the system sends no email and returns the same generic confirmation

### Requirement: Parent can view associated students' learning progress
The system SHALL show an authenticated parent the approved students associated with the parent's confirmed email, their study activity, subjects and topics practiced, areas to revisit, and saved summaries.

#### Scenario: Parent has multiple associated students
- **WHEN** a parent opens the dashboard
- **THEN** the system shows a separate learning overview for each approved student associated with that email

### Requirement: Parent dashboard excludes conversation text
The system SHALL restrict parent dashboard data to learning activity and saved summaries and SHALL NOT expose conversation messages or provider credentials.

#### Scenario: Parent opens a student's learning overview
- **WHEN** the parent views an associated student's progress
- **THEN** the system returns only the permitted activity and summaries and denies access to conversation messages

#### Scenario: Parent attempts to access an unassociated student
- **WHEN** the parent requests progress for a student not associated with the parent's confirmed email
- **THEN** the system denies access without disclosing that student's data
