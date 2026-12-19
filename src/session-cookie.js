export function readSessionCookie(request) {
  const match = /(?:^|;\s*)tutor_session=([a-f0-9]{64})(?:;|$)/.exec(request.headers.cookie || '');
  return match?.[1] || '';
}
