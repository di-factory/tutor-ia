export function createResendDelivery({ apiKey, from, request = fetch }) {
  if (!apiKey || !from) throw new Error('Resend API key and sender address are required.');

  return async ({ to, subject, text }) => {
    let response;
    try {
      response = await request('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text }),
      });
    } catch {
      throw new Error('Email service unavailable.');
    }
    if (!response.ok) throw new Error('Email service rejected the request.');
  };
}
