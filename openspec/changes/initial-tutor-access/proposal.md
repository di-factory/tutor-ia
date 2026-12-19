# Proposal

## Why

Students need accessible, age-appropriate help that guides their learning. A small first release will let families use a tutor while establishing parent-approved access.

## What Changes

- Provide student registration with grade, student email, and parent email, plus approval by an emailed link before tutor access.
- Use a parent-provided OpenAI API key authorized for the student; API usage is billed separately from ChatGPT. Do not use a parent's ChatGPT plan to fulfill a child's requests unless OpenAI explicitly authorizes an applicable exception.
- Provide an English-language text chat for maths and English, adapting explanations to grade, topic, and question and prioritizing hints and questions.
- Provide a one-command, in-memory showcase using a fictional student, sample conversation history, and simulated tutor responses so the product can be previewed without provider credentials.
- Allow the Admin console to run in an explicit Admin-only mode without email or AI provider configuration, while student features remain disabled. Local Admin-only development uses email and password; production requires MFA.
- Let students return to prior conversations and see their daily allowance and reset time.
- Provide supportive responses and trusted-adult guidance when appropriate for personal crises.
- Resolve Mexico launch requirements for children's data and parental consent before deployment.
- Defer photo uploads, parent dashboards, study planning, reminders, session recaps, and practice exercises to later changes.

## Capabilities

### New Capabilities

- `student-access`: Student registration, parent approval, and authorization to access the tutor.
- `tutoring-chat`: Grade-aware text tutoring, conversation history, usage limits, and appropriate responses to personal crises.

### Modified Capabilities

- `platform-admin-access`: Permit a standalone Admin-only runtime when student service integrations are not configured.

## Impact

The project contains an early Node.js application. It uses Resend for email and the parent-authorized API-key path for live model requests. API billing is separate from ChatGPT. Mexico-specific compliance requirements remain to be resolved before live tutoring or launch.
