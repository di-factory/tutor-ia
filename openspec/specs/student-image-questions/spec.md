# student-image-questions Specification

## Purpose

Lets students include a photo of schoolwork with a tutoring question while limiting the file types, size, and retention of uploaded images.

## Requirements

### Requirement: Student can ask a question with one image
The system SHALL accept at most one JPEG, PNG, or WebP image of up to 5 MB with a tutoring question and send the image to the tutor for that request.

#### Scenario: Student submits a supported image
- **GIVEN** the student is signed in, parent-approved, and has AI access
- **WHEN** the student sends a question with one supported image no larger than 5 MB
- **THEN** the tutor receives the question and image and returns an answer in the existing conversation

#### Scenario: Student submits an unsupported or oversized image
- **WHEN** the student submits more than one image, an unsupported format, an invalid image, or a file larger than 5 MB
- **THEN** the system rejects the request with a clear error and does not send it to the tutor

### Requirement: Uploaded image is not retained
The system SHALL discard the original image after handling the tutoring request and SHALL require the student to attach it again for a later question.

#### Scenario: Student revisits a conversation with an earlier image
- **WHEN** the conversation is reopened after an image question
- **THEN** the text exchange remains available, the original image is unavailable, and any follow-up about it requires a new upload
