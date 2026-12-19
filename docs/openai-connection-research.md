# Parent-connected ChatGPT: eligibility research

Status: parent-plan flow is unsupported under current public terms; no OpenAI exception or partner approval has been received. This document records public guidance checked on 2026-12-17; it is not approval to launch.

- OpenAI's [Sign in with ChatGPT quickstart](https://developers.openai.com/siwc/quickstart) describes plan usage as separate from identity sign-in, and says commercial partner access is a limited trial.
- Its [open-source plan-usage documentation](https://developers.openai.com/siwc/token-sharing-open-source) directs developers interested in paid or remotely hosted apps to the linked interest form. Public source code alone does not establish that this hosted service can use the open-source flow.
- OpenAI's [under-18 API guidance](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance) calls for age-appropriate safeguards and says not to process personal data of children under 13 or the applicable digital-consent age through the API without first implementing Zero Data Retention. Confirm how these requirements apply to the eventual connection and product.
- OpenAI's current [Sign in with ChatGPT Terms](https://openai.com/policies/sign-in-with-chatgpt-terms/) prohibit using one user's subscription to fulfill another user's requests and require a local runtime or remote runtime controlled by the authenticated user. The parent-to-child request flow is therefore not supported by the public terms for this hosted app.

## Questions for the OpenAI partner process

1. Is a hosted education app, initially free but potentially commercial, eligible for parent-authorized plan usage?
2. Can a parent authorize their plan for tutoring used by a separate primary- or high-school student, and are there restrictions by student age or geography?
3. What authorization, revocation, session, model, content-safety, monitoring, and data-handling requirements apply?
4. Can any applicable Zero Data Retention requirement be met for this specific plan-sharing flow, and how is that verified?

Until the Mexico privacy review is complete, live AI tutoring must not be used with real student data. Use synthetic data and a simulated provider for development and demonstrations.

## Partner inquiry status

The project owner reported submitting an interest form for parent-to-child plan use. OpenAI's response and any exception have not been provided. The submission is not approval; do not ship that flow unless OpenAI explicitly authorizes this use case in writing.

## Current public terms and product decision (2026-12-17)

OpenAI's current [Sign in with ChatGPT Terms](https://openai.com/policies/sign-in-with-chatgpt-terms/) say that ChatGPT plan usage must be for the authenticated user, that requests must originate from the user's local runtime or a remote runtime only that user controls, and that an app must not use one user's subscription to fulfill another user's requests. A parent account therefore cannot be used by this hosted tutor to fulfill a child's tutoring requests under the public terms. Do not collect ChatGPT passwords, session cookies, or plan tokens through an unofficial flow. The product owner chose the already implemented parent-authorized API-key path instead. OpenAI confirms [API and ChatGPT billing are separate](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).

A supported ChatGPT plan flow for an authenticated student's own account would require separate eligibility, age, runtime-control, consent, and architecture review; it is not part of this release.

## User-approved AI access path

The project owner selected the parent-provided OpenAI API-key flow for real tutoring, subject to the separate Mexico privacy and under-13 Zero Data Retention review. API calls are billed separately from ChatGPT subscriptions. The app uses a parent-only, expiring email-link flow and encrypts the key at rest. Use synthetic data until the remaining privacy requirements are reviewed.
