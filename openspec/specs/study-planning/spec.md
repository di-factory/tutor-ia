# study-planning Specification

## Purpose

Lets students turn a learning goal and target date into an editable weekly plan and track which study sessions they complete.

## Requirements

### Requirement: Student can create a goal-based study plan
The system SHALL let a student provide a learning goal and target date and receive a suggested weekly study plan tailored to the student's grade and learning context.

#### Scenario: Student requests a plan
- **WHEN** a student submits a goal and a valid future target date
- **THEN** the tutor suggests weekly study sessions with focused topics and the system saves the plan for that student

#### Scenario: Student submits invalid plan details
- **WHEN** a student submits an empty goal or invalid target date
- **THEN** the system rejects the request with a clear correction message and saves no plan

### Requirement: Student can edit and track a study plan
The system SHALL let a student edit their own plan and mark each suggested study session complete, while preventing other students from reading or changing it.

#### Scenario: Student updates or completes a session
- **WHEN** a student edits their plan or marks one of its sessions complete
- **THEN** the system saves the change and displays the updated plan to that student

#### Scenario: Student requests another student's plan
- **WHEN** a student requests a plan they do not own
- **THEN** the system denies access without disclosing the plan

### Requirement: Parent can view a student's study plan
The system SHALL show a linked parent the associated student's plan and completion progress as part of the read-only parent dashboard.

#### Scenario: Parent views plan progress
- **WHEN** a parent opens a linked student's dashboard overview
- **THEN** the system displays that student's goal, weekly sessions, and completion status without allowing edits
