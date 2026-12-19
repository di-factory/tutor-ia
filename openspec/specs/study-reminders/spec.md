# study-reminders Specification

## Purpose

Helps students follow their study plans with scheduled email reminders, while giving parents control over whether reminders are sent.

## Requirements

### Requirement: Student can choose study reminder times
The system SHALL let a student choose the days and local time for study reminders using the Mexico City time zone.

#### Scenario: Student saves a reminder schedule
- **WHEN** a student saves one or more reminder days and a valid local time
- **THEN** the system stores the schedule for that student's study plan

### Requirement: Student email must be verified before reminder delivery
The system SHALL send a verification link to the student's email and SHALL send study reminders to that address only after verification.

#### Scenario: Student verifies their email
- **WHEN** a student opens a valid, unused verification link sent to their address
- **THEN** the system marks the address verified and allows future reminders to be sent there

#### Scenario: Student email is not verified
- **WHEN** a reminder is due for a student whose email is not verified
- **THEN** the system sends the reminder to the associated parent email only

### Requirement: Study reminders are sent to the parent and eligible student
The system SHALL send a scheduled study reminder to the associated parent email and to the student email only when it is verified and parent reminders are not paused.

#### Scenario: Reminder is due and enabled
- **WHEN** a student's reminder schedule becomes due
- **THEN** the system emails the parent and, if verified, the student without including conversation text

### Requirement: Parent can pause and resume reminders
The system SHALL let an authenticated parent pause or resume reminders for each associated student.

#### Scenario: Parent pauses reminders
- **WHEN** a parent pauses reminders for an associated student
- **THEN** no further reminders are sent for that student until reminders are resumed

#### Scenario: Parent resumes reminders
- **WHEN** a parent resumes reminders for an associated student
- **THEN** future scheduled reminders are sent according to the student's saved schedule
