export function createRegistration({ accounts, sendApprovalEmail }) {
  async function register(details) {
    const student = accounts.register(details);
    try {
      await accounts.sendApproval(student.id, sendApprovalEmail);
      return { student, approvalEmailSent: true };
    } catch {
      // Keep the account pending so the student can sign in and retry delivery.
      return { student, approvalEmailSent: false };
    }
  }

  async function resendApproval(sessionToken) {
    const student = accounts.getSession(sessionToken);
    if (!student || student.approved) return false;
    await accounts.sendApproval(student.id, sendApprovalEmail);
    return true;
  }

  function signIn(email, password) {
    const student = accounts.authenticate(email, password);
    if (!student) return null;
    return { student, sessionToken: accounts.createSession(student.id) };
  }

  return { register, signIn, resendApproval };
}
