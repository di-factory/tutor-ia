# Tasks

## 1. Foundations and launch requirements

- [ ] 1.1 Choose the application stack and document local install, development, build, and check commands; verify those commands on a clean setup.
- [x] 1.2 Establish formatting, linting, and a test framework; verify the configured checks run from the repository root.
- [ ] 1.3 Determine Mexico-specific consent and child-data requirements, provider suitability, retention, deletion, and recovery procedures; record reviewed decisions before collecting real student data or launching.
- [ ] 1.4 Set the supported grades and topics, daily allowance and reset policy; record the values and acceptance criteria before configuring the release.

## 2. Student access

- [ ] 2.1 Implement student registration, authentication, and pending approval state; test required fields and isolation between accounts.
- [ ] 2.2 Implement approval email delivery and single-use, expiring approval links; test successful, invalid, expired, reused, and delivery-failure cases.
- [ ] 2.3 Enforce approval on tutoring requests and allow the introduction before approval; test both server access and the visible experience.
- [ ] 2.4 Document required configuration and provide sanitized environment examples; verify setup with a test email provider.

## 3. Tutoring

- [ ] 3.1 Add subject and topic selection, including Other, and grade-aware English text tutoring; test submitted context and guided response behavior with a controlled AI provider.
- [ ] 3.2 Persist and resume conversations with server-side ownership checks; test continuation and cross-student access denial.
- [ ] 3.3 Implement configurable daily limits and display remaining allowance and reset time; test enforcement and reset behavior.
- [ ] 3.4 Implement crisis-response handling and provider-failure messaging; evaluate representative age-appropriate and crisis scenarios and document limitations.
- [ ] 3.5 Document AI and storage configuration without secrets; verify the documented setup using non-production data.

## 4. Integration

- [ ] 4.1 Exercise signup, approval, tutoring, history, and allowance end to end; verify failures do not grant unauthorized access.
- [ ] 4.2 Confirm launch decisions and privacy safeguards are implemented and reviewed; verify deployment and rollback using non-production data.
