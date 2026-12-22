# Design

## Context

The project has an early Node.js application with account, email, and experimental tutoring components. The first launch market is Mexico and the student-facing language is English. See the proposal for motivation and the capability specs for behavior.

## Goals / Non-Goals

**Goals:** Establish a small web application with server-enforced approval, private student conversations, and configurable usage controls.

**Non-Goals:** Implementing parent dashboards, image processing, reminders, billing, or school administration in this change.

## Decisions

- Use a server-backed application with persistent student, approval, conversation, and usage records. A purely browser-local prototype would not reliably enforce approval or preserve conversations across devices.
- Treat approval as a server-side account state; issue a limited-lifetime, single-use approval token and enforce the state on every tutoring request. Hiding the chat in the interface alone cannot prevent unapproved use.
- Use Resend behind a replaceable email interface. The active AI connection is a parent-authorized OpenAI API key entered through a single-use email link; API usage is billed separately from ChatGPT. Do not use a parent's ChatGPT plan to fulfill a child's requests unless OpenAI explicitly authorizes an applicable exception. Current public Sign in with ChatGPT terms prohibit using one user's plan for another user's requests and require the runtime to be controlled by the authenticated user. Encrypt keys at rest, never return them to student clients, and provide a parent link to disconnect.
- Keep the provider connection behind a server-side interface. Do not use an app-owned API key or unofficial ChatGPT token reuse. The owner-approved parent API-key flow remains the supported tutoring path; its API charges are separate from any ChatGPT subscription.
- Check applicable OpenAI child-data requirements, including its under-13 Zero Data Retention guidance for API processing, against the actual integration before processing real data. `store: false` alone is not proof of Zero Data Retention.
- Keep the daily limit and reset policy configurable. This allows the business to set the allowance without changing the tutoring interface; the actual values require a product decision.
- Isolate each student's conversation history and enforce authorization on the server. Conversation access must not rely on a client-provided student identifier alone.
- Keep the showcase separate from the configured app: seed a fictional learner and sample history in `:memory:`, simulate tutor responses, bind only to loopback, and expose it through a clearly labeled `/demo` route. The demo must make no email or model-provider calls and must not use the persistent account database.
- Provide an explicit Admin-only runtime for owner setup and operations without Resend or OpenAI configuration. It uses the persistent account database and Admin MFA encryption key, mounts only Admin pages and APIs, and leaves student registration, approval, and tutoring unavailable. In `NODE_ENV=development`, this runtime allows password-only Admin sign-in to simplify local setup; configured and production runtimes always require MFA. This avoids fake provider credentials and lets the owner administer the platform independently of student-service setup.
- Bind the configured server to loopback by default so local development and Tailscale Serve use the same listener; deployments can override `HOST` when their hosting setup requires another interface.
- In `npm run dev`, omit the cookie `Secure` attribute only when `HOST` is loopback so an owner can sign in over local HTTP. All other Admin sessions retain Secure cookies.
- Provide `npm run dev:admin` on a separate loopback port so local Admin development avoids colliding with existing services on the normal app port.
- Provide a local MFA reset CLI for Admin-only development that preserves the owner and data, revokes sessions, and refuses to run outside development mode.

## Risks / Trade-offs

- [Email access alone may not establish appropriate parental consent] → Determine and implement a consent process suitable for the Mexico launch before collecting children's data or deploying.
- [Tutor responses may be inaccurate or unsafe] → Test age-appropriate tutoring and crisis responses, make limitations clear, and review provider safeguards.
- [Personal data could be over-collected or exposed] → Minimize collection and access, review provider data handling and retention, and define deletion and recovery procedures before launch.
- [Provider outages or email delivery failure block access] → Surface failures and provide a safe retry path without granting approval.
- [Parent ChatGPT plan use for a child's tutoring request is not supported by current public terms] → Keep it disabled unless OpenAI provides explicit authorization; use the separately billed parent API-key flow.
- [Disconnected or expired parent authorization may be reused] → Check the encrypted parent connection before each request, use expiring single-use email links for connect/disconnect, and stop use on revocation.
- [A compromised encryption secret would expose stored parent API keys] → Generate a random 32-byte key, keep it outside the database and source control, and document key rotation and recovery before production.

## Migration Plan

This is a greenfield deployment. Set up a non-production environment and verify approval, authorization, data handling, and tutoring before launch; if deployment fails, disable registration and tutoring and restore the previous deployment. Resolve production retention and rollback procedures before launch.
