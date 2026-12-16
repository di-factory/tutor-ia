# Repository Guidelines

## Project Structure & Module Organization

Application code is in `src/`, automated tests are in `tests/`, product notes are in `docs/`, and OpenSpec changes and specifications are in `openspec/`.

## Build, Test, and Development Commands

Use Node.js 24 or later and npm. From the repository root, run `npm ci` to install dependencies, `npm run dev` for the development server, `npm start` to run it, `npm run build` to check source syntax, and `npm run check` for all configured checks. The server defaults to port 3000; set `PORT` to change it.

## Coding Style & Naming Conventions

Use the project's JavaScript formatting and lint rules. Run `npm run format` to format files and `npm run lint` to check them.

## Testing Guidelines

Use Node's built-in test runner with tests in `tests/`. Run `npm test`; HTTP integration tests require permission to bind a local port. No coverage target is configured yet.

## Commit & Pull Request Guidelines

No accessible Git history is available to establish a commit convention. Write concise, imperative commit subjects that describe the change, such as `Add lesson model`. Pull requests should explain the purpose and behavior of the change, link any relevant issue, and describe the checks performed. Include screenshots when changing a user interface.

## Configuration & Secrets

Keep credentials and local environment files out of version control. Document required configuration variables and provide a sanitized example when configuration is introduced.
