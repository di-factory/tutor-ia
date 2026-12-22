# Tasks

Product owner direction: defer the Mexico privacy review to counsel later. This does not block the local synthetic showcase; review remains required before using real student data or launching publicly.

## 1. Foundations and launch requirements

- [x] 1.1 Choose the application stack and document local install, development, build, and check commands; verify those commands on a clean setup.
- [x] 1.2 Establish formatting, linting, and a test framework; verify the configured checks run from the repository root.
- [ ] 1.3 Determine Mexico-specific consent and child-data requirements, provider suitability, retention, deletion, and recovery procedures; record reviewed decisions before collecting real student data or launching, including OpenAI's requirements for the selected integration and under-13 data.
- [x] 1.4 Set the supported grades and topics, daily allowance and reset policy; record the values and acceptance criteria before configuring the release.

## 2. Student access

- [x] 2.1 Implement student registration, authentication, and pending approval state; test required fields and isolation between accounts.
- [x] 2.2 Implement approval email delivery and single-use, expiring approval links; test successful, invalid, expired, reused, and delivery-failure cases.
- [x] 2.3 Enforce parent approval and an authorized parent connection on tutoring requests while allowing the introduction; test both server access and the visible experience, including missing and revoked connections.
- [x] 2.4 Document required configuration and provide sanitized environment examples; verify setup with a test email provider.
- [x] 2.5 Verify with OpenAI's current supported program that a parent can connect their own ChatGPT plan to this hosted application for the intended ages and use; record eligibility and the approved plan-connection flow. The parent API-key fallback is separate and does not depend on this decision. Current public Sign in with ChatGPT terms prohibit using one user's plan for another user's requests and require a user-controlled runtime; no exception or partner approval has been received. The owner selected the separately billed parent API-key flow.
- [x] 2.6 Implement the parent-authorized API-key connection and disconnection flow without exposing provider credentials to students; test ownership, missing, expired, and revoked access. Keep a replaceable provider interface if a future supported plan flow is approved.

## 3. Tutoring

- [x] 3.1 Add subject and topic selection, including Other, and grade-aware English text tutoring; test submitted context and guided response behavior with a controlled AI provider.
- [x] 3.2 Persist and resume conversations with server-side ownership checks; test continuation and cross-student access denial.
- [x] 3.3 Implement configurable daily limits and display remaining allowance and reset time; test enforcement and reset behavior.
- [x] 3.4 Implement crisis-response handling and provider-failure messaging; evaluate representative age-appropriate and crisis scenarios and document limitations. Covered with synthetic deterministic and controlled-provider checks; live-model evaluation remains a pre-launch activity.
- [x] 3.5 Document the parent API-key fallback and encrypted storage configuration without secrets; verify the documented setup using non-production data and a simulated AI provider.
- [x] 3.6 Parse tutor text from the raw Responses API HTTP output; verify the documented response shape returns an answer through the provider adapter.

## 4. Integration

- [x] 4.1 Exercise signup, approval, parent connection, tutoring, history, disconnection, and allowance end to end; verify failures do not grant unauthorized access or use another parent's connection with non-production services.
- [x] 4.2 Verify the synthetic demo can be stopped and restored through Tailscale using fictional data, while preserving unrelated Serve routes such as Paperclip.
- [x] 4.3 Verify configured-app bootstrap, SQLite migration, backup restore, and restart with a synthetic database and temporary credentials; make no external provider requests.
- [x] 4.4 Verify the Tutor HTTP health endpoint on the iMac returns HTTP 200 with `{"status":"ok"}`.
- [x] 4.5 Implement explicit Admin-only startup without email or AI configuration; require a valid Admin MFA encryption key, keep student endpoints disabled, and allow local development sign-in on loopback.
- [x] 4.6 Provision the Admin owner on the iMac and enroll MFA while student services remain disabled.
- [x] 4.7 Add local MFA recovery for Admin-only development without changing the password or account data.
- [x] 4.8 Verify Admin sign-in through `npm run dev:admin` on loopback, without changing Tailscale routes.
- [ ] 4.9 Configure the iMac's account-enabled server with local non-production credentials; verify parent approval email and parent-authorized AI tutoring using synthetic student data. Keep credentials out of the repository and chat.
- [x] 4.10 Provide a one-command showcase with fictional student data and simulated tutor responses; verify it starts without external credentials and keeps data in memory.
- [x] 4.11 Allow email-and-password-only Admin sign-in in Admin-only development mode; retain MFA in configured and production runtimes and show the correct sign-in fields in each mode.
