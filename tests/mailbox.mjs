/* In-process mailbox for isolated tests. Requests never reach an email provider. */
export function testMailbox() {
  process.env.MEMBER_EMAIL_MODE = 'required';
  const fetchOriginal = globalThis.fetch;
  const inbox = new Map();
  process.env.RESEND_API_KEY = 'local-test-secret';
  process.env.OTP_FROM_EMAIL = 'test@example.org';
  globalThis.fetch = async (url, options) => {
    if (url !== 'https://api.resend.com/emails') return fetchOriginal(url, options);
    const message = JSON.parse(options.body);
    inbox.set(message.to[0], message.text.match(/\b\d{6}\b/)[0]);
    return new Response('{}', {status:200});
  };
  return inbox;
}

export async function withEmailCode(call, data, inbox) {
  if (!data.email) return data;
  const sent = await call('members/email-code','POST',data);
  if (!sent.challenge) throw new Error(sent.error || 'Email challenge missing');
  return {...data, challenge:sent.challenge, otp:inbox.get(data.email)};
}
