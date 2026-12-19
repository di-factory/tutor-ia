# session-summaries Specification

## Purpose

Gives students and parents a concise record of learning at the end of a session, shaped by a global Markdown template managed by the platform owner.

## Requirements

### Requirement: Student can finish a session and save a summary
The system SHALL create and save a concise summary when a student explicitly finishes a tutoring session.

#### Scenario: Student finishes a session
- **WHEN** a student chooses to finish a conversation
- **THEN** the system creates and saves a summary for that conversation using the current template

#### Scenario: Summary generation fails
- **WHEN** the tutor cannot create a valid summary
- **THEN** the conversation remains available, no incomplete summary is saved, and the student can retry

### Requirement: Summary contains required learning sections
Each saved summary SHALL include what was studied, what the student understood, and next steps, with a safety note when relevant.

#### Scenario: Summary is generated
- **WHEN** a session summary is saved
- **THEN** it contains the required learning sections and includes a safety note when the conversation requires one

### Requirement: Owner can edit and preview the global summary template
The system SHALL let an authenticated owner edit a Markdown template, preview its supported formatting, and add, reorder, or remove optional sections while preserving the required learning sections.

#### Scenario: Owner saves a valid template
- **WHEN** an authenticated owner saves a template containing all required sections
- **THEN** the system uses it for future summaries and records the setting change in the Admin audit history

#### Scenario: Owner submits a template missing required sections
- **WHEN** an authenticated owner attempts to save a template without a required section
- **THEN** the system rejects the change and keeps the current template

### Requirement: Template changes do not rewrite saved summaries
The system SHALL keep existing summaries unchanged when the owner edits the global template.

#### Scenario: Owner updates the template
- **WHEN** a new template is saved
- **THEN** summaries already created remain unchanged and later summaries use the new template

### Requirement: Student and parent can read summaries without conversation access
The system SHALL show a student's saved summaries to that student and the linked parent while keeping summaries read-only and parent access limited to summaries and learning activity.

#### Scenario: Student reads a saved summary
- **WHEN** a signed-in student opens one of their saved summaries
- **THEN** the system displays the summary without allowing it to be edited

#### Scenario: Parent reads a linked student's summary
- **WHEN** an authenticated parent opens a linked student's summary
- **THEN** the system displays that summary and does not expose conversation messages
