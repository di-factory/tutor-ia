# platform-operations Specification

## Purpose

Gives the platform owner visibility into service operation and safe control of daily question allowances without exposing student work or infrastructure secrets.

## Requirements

### Requirement: Owner can configure the default daily question limit
The system SHALL allow an authenticated owner to set a positive daily question limit used for students without an individual override, apply it consistently using the existing Mexico City daily reset window, and audit each change.

#### Scenario: Owner updates the default allowance
- **WHEN** an authenticated owner saves a valid positive daily limit
- **THEN** the new default applies to subsequent usage checks for students without an override and the change is audited

#### Scenario: Owner submits an invalid allowance
- **WHEN** an authenticated owner submits a missing, non-integer, zero, negative, or out-of-range limit
- **THEN** the system rejects the change and retains the previous setting

### Requirement: Owner can configure a per-student daily limit override
The system SHALL allow an authenticated owner to assign or clear a valid per-student daily question limit override, with the effective limit visible in the account summary and every change audited.

#### Scenario: Owner assigns a student override
- **WHEN** an authenticated owner assigns a valid limit override to a student
- **THEN** subsequent usage checks use that student's override and record the change in the audit history

#### Scenario: Owner clears a student override
- **WHEN** an authenticated owner clears a student's override
- **THEN** subsequent usage checks use the current global default and record the change in the audit history

### Requirement: Owner analytics use privacy-preserving operational data
The system SHALL present operational counts and trends for registrations, approval states, active students, successful tutoring answers, quota consumption and exhaustion, and provider failures, with breakdowns by grade, subject, and topic where available, without exposing conversation message text or provider credentials.

#### Scenario: Owner views analytics
- **WHEN** an authenticated owner selects an analytics time range
- **THEN** the system returns bounded counts and trends for the selected range and supported breakdowns without returning message contents or secrets

#### Scenario: Analytics data is unavailable or incomplete
- **WHEN** a metric cannot be calculated from recorded events
- **THEN** the system identifies it as unavailable or incomplete rather than presenting an invented zero or estimate

### Requirement: Analytics event collection excludes conversation content
The system SHALL record only the minimum operational metadata needed to calculate analytics and SHALL NOT copy student questions, tutor answers, or other conversation message content into analytics records.

#### Scenario: A tutoring answer completes
- **WHEN** a tutoring answer succeeds or fails
- **THEN** the system records the outcome and relevant usage context such as student, time, grade, subject, and topic without recording question or answer text

### Requirement: Owner analytics access is bounded
The system SHALL restrict analytics to authenticated owners and limit each query to a supported date range and bounded result size.

#### Scenario: Unauthenticated analytics request
- **WHEN** a request without an authenticated Admin session asks for analytics
- **THEN** the system denies the request without returning metric or account data

#### Scenario: Owner requests a range beyond supported limits
- **WHEN** an authenticated owner requests a date range or result size outside configured bounds
- **THEN** the system rejects or safely bounds the request and returns no unbounded data set
