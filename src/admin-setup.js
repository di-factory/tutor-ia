import { createAccounts } from './accounts.js';
import { createAdminStore } from './admin-store.js';
import { createTotpSecret, totpUri } from './totp.js';

const action = process.argv[2] || 'provision';
const databasePath = process.env.DATABASE_PATH || 'data/tutor.sqlite';
const encryptionKey = process.env.ADMIN_MFA_ENCRYPTION_KEY;
const email = process.env.ADMIN_OWNER_EMAIL || process.argv[3];
const password = process.env.ADMIN_OWNER_PASSWORD;
let outputEmail = email;

if (databasePath === 'data/tutor.sqlite') {
  const { mkdirSync } = await import('node:fs');
  mkdirSync('data', { recursive: true });
}
if (action === 'provision' && (process.env.ADMIN_SETUP_TOKEN || '').length < 32) {
  throw new Error(
    'Set a temporary ADMIN_SETUP_TOKEN of at least 32 characters before provisioning.',
  );
}
if (action === 'recover-mfa' && (process.env.ADMIN_RECOVERY_TOKEN || '').length < 32) {
  throw new Error(
    'Set a temporary ADMIN_RECOVERY_TOKEN of at least 32 characters for local recovery.',
  );
}
if (
  action === 'dev-reset-mfa' &&
  (process.env.NODE_ENV !== 'development' || process.env.ADMIN_ONLY_MODE !== 'true')
) {
  throw new Error('Use dev-reset-mfa only with npm run admin:dev-reset-mfa.');
}
if ((!email && action !== 'dev-reset-mfa') || (action === 'provision' && !password)) {
  throw new Error('Provide the owner email and, for provisioning, ADMIN_OWNER_PASSWORD.');
}

const accounts = createAccounts(databasePath);
const store = createAdminStore(databasePath, { encryptionKey });
try {
  const secret = createTotpSecret();
  if (action === 'provision') {
    const owner = store.provisionOwner({
      email,
      password,
      totpSecret: secret,
      setupToken: process.env.ADMIN_SETUP_TOKEN,
    });
    console.log(`Provisioned owner ${owner.email}. Add this account to an authenticator app now:`);
  } else if (action === 'recover-mfa') {
    store.resetOwnerMfa(email, secret, process.env.ADMIN_RECOVERY_TOKEN);
    console.log(`Reset MFA for ${email}. Add the new account to an authenticator app now:`);
  } else if (action === 'dev-reset-mfa') {
    outputEmail = store.resetOwnerMfaForDevelopment(email, secret);
    console.log(
      `Reset development MFA for ${outputEmail}. Add the new account to an authenticator app now:`,
    );
  } else {
    throw new Error('Use provision, recover-mfa, or dev-reset-mfa.');
  }
  console.log(totpUri(outputEmail, secret));
  console.log(
    'The authenticator code is required at each Admin sign-in. Remove the temporary token from your environment.',
  );
} finally {
  store.close();
  accounts.close();
}
