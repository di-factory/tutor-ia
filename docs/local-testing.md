# Run Tutor IA locally

Tutor IA is not deployed yet. Use the synthetic demo to preview the experience immediately, or configure email and a parent's API key for the real provider flow.

## Open the interactive demo

From the repository root, run:

```bash
npm run demo
```

Open [http://127.0.0.1:3000/demo](http://127.0.0.1:3000/demo). The demo signs in a sample Grade 6 student and includes example maths and English sessions. Its data lives in memory and resets when the server stops. The tutor is simulated; no email is sent and no AI API is called.

The demo account is `alex.demo@example.test` with password `demo-password-123`. The `/demo` link signs in automatically.

Press `Ctrl+C` in the terminal to stop the demo.

## Open the demo from another browser over Tailscale

Keep `npm run demo` running on the iMac. In another iMac terminal, forward an unused HTTPS port to the local demo port:

```bash
tailscale serve --https=9443 127.0.0.1:3000
```

Open the Tailscale URL it prints and add `/demo` to the end. For example, `https://your-imac.tailnet.ts.net:9443/demo`. The `/demo` path signs in as the fictional, already-approved sample student; it does not approve newly registered students. Open the link from a device signed into the same tailnet. If Tailscale reports a port conflict, check `tailscale serve status` and choose another unused HTTPS port; do not reset an existing Serve configuration.

Tailscale Serve is private to your tailnet. See the [Tailscale Serve guide](https://tailscale.com/docs/features/tailscale-serve).

### Stop or roll back the private demo

Press `Ctrl+C` in the terminal running `npm run demo` to stop the app. To remove only its Tailscale route, first check `tailscale serve status`, then run `tailscale serve --https=9443 127.0.0.1:3000 off` if that output shows the demo on HTTPS port 9443. Use the port and target shown by your status if they differ. Do not run `tailscale serve reset`; that removes other Serve routes, including services such as OpenClaw. To restore the demo, start `npm run demo` again and re-add the route if you removed it.

## Open the Admin console without student services

Admin-only mode makes the Admin console available without Resend or AI provider configuration. Student registration, parent email, and tutoring stay disabled. Admin-only development uses email and password; configured and production runtimes require MFA. In `.env`, set:

```dotenv
ADMIN_ONLY_MODE=true
ADMIN_MFA_ENCRYPTION_KEY=<output of openssl rand -hex 32>
```

Keep `DATABASE_PATH` unset to use `data/tutor.sqlite`, or set it to a persistent local database path. Also set temporary `ADMIN_SETUP_TOKEN` (at least 32 characters), `ADMIN_OWNER_EMAIL`, and `ADMIN_OWNER_PASSWORD`, then run `npm run admin:setup`. Add the printed account to an authenticator app and remove those three temporary values from `.env`; keep and back up `ADMIN_MFA_ENCRYPTION_KEY` securely.

For local development, run `npm run dev:admin` and open [http://127.0.0.1:3001/admin](http://127.0.0.1:3001/admin). This uses the existing Admin database and owner, binds to loopback, and needs no email or AI provider. Admin-only development sign-in requires only the provisioned owner's email and password; the configured and production runtimes continue to require MFA. The normal server binds to `127.0.0.1` by default, matching Tailscale Serve's local proxy target; set `HOST` only if your deployment needs another interface. The Admin-only app serves Admin pages and APIs; student pages and APIs stay disabled. For HTTPS access through Tailscale on port 3000, run `npm start` and open `https://your-imac.tailnet.ts.net:9443/admin`. To enable student features later, remove `ADMIN_ONLY_MODE=true` and configure the email and parent API-key settings below.

Admin-only development sign-in does not need an authenticator code, and it preserves the stored MFA secret for use in the configured or production runtime. The optional `npm run admin:dev-reset-mfa` command is only needed if that stored MFA secret itself must be replaced; production recovery still requires the out-of-band recovery token.

## Run the configured app

The real email and AI provider flow uses the setup below.

### Provision the platform owner

Admin access is separate from student registration. Generate a different 32-byte MFA encryption key and add it to the private `.env` file as `ADMIN_MFA_ENCRYPTION_KEY`. To provision the first owner, set temporary `ADMIN_SETUP_TOKEN` (at least 32 random characters), `ADMIN_OWNER_EMAIL`, and `ADMIN_OWNER_PASSWORD` values in `.env`, then run:

```bash
npm run admin:setup
```

Add the printed `otpauth://` account to an authenticator app. Keep the setup token as the out-of-band recovery token in a password manager or other secure offline store; remove it from `.env` after setup. The app encrypts the MFA secret at rest. Keep `ADMIN_MFA_ENCRYPTION_KEY` backed up securely: losing it prevents Admin sign-in.

For recovery, temporarily set `ADMIN_RECOVERY_TOKEN` to the original setup token, set `ADMIN_OWNER_EMAIL`, and run `npm run admin:recover-mfa`. The command requires the local recovery token, replaces the MFA secret, revokes all Admin sessions, records the recovery action, and prints a new authenticator URI. The recovery token remains the out-of-band recovery credential. Remove it from `.env` after use. There is no web-based owner registration or recovery endpoint.

Keep a secure backup of `ADMIN_MFA_ENCRYPTION_KEY` and the recovery token separately from the database. Admin sessions expire after 30 minutes idle or 8 hours absolute. Daily limits accept 1–1,000 questions. Analytics offers 7, 30, or 90 days and custom ranges up to 365 days; older records are marked incomplete because the app cannot reconstruct past provider outcomes from stored conversations.

### Migration backup and rollback

The configured app applies versioned SQLite migrations at startup (currently schema version 8, including account recovery, parent access, summaries, plans, and reminder records). Before its first startup after this change, stop the service and back up the database:

```bash
cp data/tutor.sqlite data/tutor.sqlite.pre-admin.bak
```

For a non-production migration check, copy the database to a separate path, set `DATABASE_PATH=data/admin-verify.sqlite`, and start the configured app against that copy. For rollback, stop the service, restore `data/tutor.sqlite.pre-admin.bak` to `data/tutor.sqlite`, then restore the matching application version. Do not run an older application against the migrated database unless backward compatibility has been verified.

## Configure

1. Install Node.js 24 or later.
2. From the repository root, run `npm ci`.
3. Copy `.env.example` to `.env`.
4. Set `RESEND_API_KEY` and `RESEND_FROM` to an API key and verified sender from your Resend account. Keep the sender authorized by Resend.
5. Set `APP_BASE_URL=http://localhost:3000` for a local test.
6. Generate a 32-byte encryption key with `openssl rand -hex 32` and set its output as `PARENT_KEY_ENCRYPTION_KEY`. Do not commit or share this key.
7. Keep `DAILY_QUESTION_LIMIT=10` and `OPENAI_MODEL=gpt-6.3-astra`, or change them for your test.

## Start and try it

Run `npm run dev`, then open [http://localhost:3000](http://localhost:3000).

Create a student account with an email address you can access. Open the parent approval email, approve the account, and sign in as the student. From the student page, request a parent AI setup link. Open that email and enter the parent's OpenAI API key. This API key is billed separately from a ChatGPT subscription. The parent key is encrypted by the app and is not shown to the student.

Try a maths or English topic, continue the conversation, and check the remaining daily allowance. The database lives in the ignored `data/` directory. For a clean local reset, stop the server and remove that directory.

### Try the student learning workflow

After parent approval and sign-in, students can attach one JPEG, PNG, or WebP photo of up to 5 MB to a question. The photo is sent for that turn and is not saved. When a tutoring session is finished, choose **Finish session and save summary**. Summaries are read-only, and the parent dashboard shows summaries and learning activity without conversation text.

Students can create a learning goal with a future target date, review and edit the tutor's suggested weekly plan, and check sessions off. The parent dashboard shows plan progress read-only. Students can choose reminder days and a time in `America/Mexico_City`; reminders are sent to the approved parent email, then to the student after the student verifies their email from the reminder settings. Parents can pause or resume reminders for each child from the parent dashboard.

The Admin Settings section contains the global Markdown template for future session summaries. It requires the three core learning headings and includes a safe preview. Template changes do not edit summaries already saved. Student email verification and study reminders use the existing Resend configuration; no extra scheduler service or environment variable is required. The app checks for due reminders every minute while the configured server is running and records each local occurrence in SQLite before attempting delivery. A missed occurrence is not replayed after an outage.

## Before real student use

Use synthetic accounts and questions until the Mexico privacy review is complete. OpenAI's guidance requires Zero Data Retention before processing personal data of children under 13 or the applicable digital-consent age; `store: false` on API requests does not itself establish Zero Data Retention. For a hosted parent email link, replace the localhost base URL with the deployed HTTPS address.
