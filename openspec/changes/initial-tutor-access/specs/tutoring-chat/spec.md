# Tutoring chat

## Purpose

Provide approved students with guided text tutoring and access to their previous conversations.

## ADDED Requirements

### Requirement: Guided tutoring
The tutor SHALL respond in English to maths and English questions using the student's grade, topic, and question, starting with guidance such as questions and hints.

#### Scenario: Student asks a question
- **WHEN** an approved student selects a subject and topic and sends a question
- **THEN** the tutor uses the authorized parent connection and responds with guidance adapted to that context and the student's grade

#### Scenario: Parent connection becomes unavailable
- **WHEN** the parent connection is disconnected or cannot be used for a tutoring request
- **THEN** the system does not use another user's connection and explains that tutoring is unavailable

### Requirement: Topic selection
The system SHALL offer a topic list and an Other option for student-provided topics.

#### Scenario: Student chooses another topic
- **WHEN** a student chooses Other and provides a topic
- **THEN** the tutor uses that topic as context for the conversation

### Requirement: Conversation history
The system SHALL allow a student to revisit and continue their own prior conversations.

#### Scenario: Continue a conversation
- **WHEN** an approved student opens a previous conversation and sends a message
- **THEN** the system continues that conversation with its previous context

### Requirement: Daily usage allowance
The system SHALL enforce a configured daily tutoring allowance and display the student's remaining allowance and reset time.

#### Scenario: Allowance exhausted
- **WHEN** a student has used their daily allowance and attempts another tutoring request
- **THEN** the system declines the request and displays when the allowance resets

### Requirement: Personal crisis response
When a student raises a personal crisis, the tutor SHALL respond supportively and encourage contact with a trusted adult when appropriate.

#### Scenario: Student describes a personal crisis
- **WHEN** a student asks for help with a personal crisis
- **THEN** the tutor responds supportively and, when appropriate, suggests contacting a trusted adult
