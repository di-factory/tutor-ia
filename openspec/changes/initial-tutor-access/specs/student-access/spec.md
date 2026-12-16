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
The system SHALL prevent accounts without parent approval from accessing tutoring while allowing them to view an introduction.

#### Scenario: Tutoring before approval
- **WHEN** an unapproved student attempts to use the tutor
- **THEN** the system denies tutoring access and indicates that parent approval is pending
