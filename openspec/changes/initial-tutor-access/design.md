# Design

## Context

The project has no application code or selected stack. The first launch market is Mexico and the student-facing language is English. See the proposal and capability specs for scope and behavior.

## Goals / Non-Goals

**Goals:** Establish a small web application with server-enforced approval, private student conversations, and configurable usage controls.

**Non-Goals:** Implementing parent dashboards, image processing, reminders, billing, or school administration in this change.

## Decisions

- Use a server-backed application with persistent student, approval, conversation, and usage records. A purely browser-local prototype would not reliably enforce approval or preserve conversations across devices.
- Treat approval as a server-side account state; issue a limited-lifetime, single-use approval token and enforce the state on every tutoring request. Hiding the chat in the interface alone cannot prevent unapproved use.
- Place email delivery and AI calls behind replaceable service interfaces. Concrete providers are not yet selected; this allows evaluation of their child-data handling before deployment.
- Keep the daily limit and reset policy configurable. This allows the business to set the allowance without changing the tutoring interface; the actual values require a product decision.
- Isolate each student's conversation history and enforce authorization on the server. Conversation access must not rely on a client-provided student identifier alone.

## Risks / Trade-offs

- [Email access alone may not establish appropriate parental consent] → Determine and implement a consent process suitable for the Mexico launch before collecting children's data or deploying.
- [Tutor responses may be inaccurate or unsafe] → Test age-appropriate tutoring and crisis responses, make limitations clear, and review provider safeguards.
- [Personal data could be over-collected or exposed] → Minimize collection and access, review provider data handling and retention, and define deletion and recovery procedures before launch.
- [Provider outages or email delivery failure block access] → Surface failures and provide a safe retry path without granting approval.

## Migration Plan

This is a greenfield deployment. Set up a non-production environment and verify approval, authorization, data handling, and tutoring before launch; if deployment fails, disable registration and tutoring and restore the previous deployment. Resolve production retention and rollback procedures before launch.
