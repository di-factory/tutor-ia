# Student access

## Purpose

Give students access to tutoring after a parent has approved their account.

## ADDED Requirements

### Requirement: Student registration
The system SHALL collect the student's email address, grade, and parent email during registration.

#### Scenario: Registration submitted
- **WHEN** a student submits the required information
- **THEN** the system creates a pending account and initiates an approval email to the parent

### Requirement: Parent approval
The system SHALL enable a parent to approve a pending student account through an emailed link.

#### Scenario: Parent approves
- **WHEN** the parent follows a valid approval link and confirms approval
- **THEN** the student account becomes eligible for tutor access

#### Scenario: Invalid approval link
- **WHEN** an invalid, expired, or already used approval link is submitted
- **THEN** the system does not approve the account and explains that the link is invalid

### Requirement: Restrict unapproved accounts
The system SHALL prevent accounts without parent approval or an authorized parent AI connection from accessing tutoring while allowing them to view an introduction.

#### Scenario: Tutoring before approval
- **WHEN** an unapproved student attempts to use the tutor
- **THEN** the system denies tutoring access and indicates that parent approval is pending

#### Scenario: Tutoring without a parent connection
- **WHEN** an approved student attempts tutoring and the parent's AI connection is missing, unavailable, or revoked
- **THEN** the system denies tutoring access and explains that the parent connection needs attention

### Requirement: Parent controls AI connection
The system SHALL allow the parent to authorize and disconnect their AI connection without sharing provider credentials with the student.

#### Scenario: Parent disconnects access
- **WHEN** the parent disconnects the AI connection
- **THEN** the system stops using it for the student's tutoring requests
