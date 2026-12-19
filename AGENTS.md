# Repository Guidelines

## Project Structure & Module Organization

Application code is in `src/`, browser assets are in `public/`, automated tests are in `tests/`, product notes are in `docs/`, and OpenSpec changes and specifications are in `openspec/`.

## Build, Test, and Development Commands

Use Node.js 24 or later and npm. From the repository root, run `npm ci` to install dependencies, `npm run demo` for the in-memory product showcase, `npm run dev` for the configured development server, `npm start` to run it, `npm run build` to check source syntax, and `npm run check` for all configured checks. The server defaults to port 3000; set `PORT` to change it. See [docs/local-testing.md](docs/local-testing.md).

## Coding Style & Naming Conventions

Use the project's JavaScript formatting and lint rules. Run `npm run format` to format files and `npm run lint` to check them.

## Testing Guidelines

Use Node's built-in test runner with tests in `tests/`. Run `npm test`; HTTP integration tests require permission to bind a local port. No coverage target is configured yet.

## Commit & Pull Request Guidelines

No accessible Git history is available to establish a commit convention. Write concise, imperative commit subjects that describe the change, such as `Add lesson model`. Pull requests should explain the purpose and behavior of the change, link any relevant issue, and describe the checks performed. Include screenshots when changing a user interface.

## Configuration & Secrets

Keep credentials and local environment files out of version control. Follow [docs/local-testing.md](docs/local-testing.md) to configure local email and encrypted parent API-key storage. `RESEND_FROM` must use a sender authorized by Resend. `OPENAI_MODEL` selects the Responses API model, and `DAILY_QUESTION_LIMIT` defaults to 10 questions per Mexico City calendar day. Parent API keys are billed separately from ChatGPT subscriptions. Without email and encryption configuration, only the health endpoint is enabled. Account data is stored in the ignored `data/` directory. Use synthetic data until the Mexico privacy decisions in `docs/mexico-privacy-notes.md` are reviewed.

## Product and Feature Workflow

- Use the repository's OpenSpec `spec-driven` workflow for product features: clarify material product decisions before planning, create or update a change with proposal, capability specs, design, and tasks, then implement against those artifacts and update task status.
- Use relevant Matt Pocock skills during feature work. Apply grilling to resolve product ambiguity, domain modeling and codebase design to shape behavior and module boundaries, and TDD to implement behavior through public seams. Review the available skill catalog and follow the applicable skill instructions.
- Check existing OpenSpec changes, specifications, and the working tree before editing. Keep unrelated work and explicitly deferred tasks untouched.
- Keep feature behavior, acceptance criteria, and implementation aligned across OpenSpec artifacts, code, and tests. Use synthetic data until privacy decisions are reviewed.
