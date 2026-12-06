import {createHmac, randomInt, randomUUID, createHash} from 'node:crypto';

export const otpTable = `CREATE TABLE IF NOT EXISTS member_email_codes (
  scope TEXT PRIMARY KEY, nonce TEXT NOT NULL, proof TEXT NOT NULL,
  sent INTEGER NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL
)`;

function error(status, message) {
  return Object.assign(new Error(message), {status});
}

// Temporary contact-only enrollment ends at midnight IST on 13 December.
export function memberEmailRequired(now = Date.now()) {
  return process.env.MEMBER_EMAIL_MODE === 'required' ||
    now >= Date.parse('2026-12-13T00:00:00+05:30');
}

export async function memberEmailVerification({requestCode, data, parent, role, email, run, limit, now}) {
  if (!email) {
    if (requestCode) throw error(400, 'This account type does not use email.');
    return;
  }
  if (!memberEmailRequired(now)) {
    if (requestCode) throw error(409, 'Email verification is temporarily paused. Create the account directly.');
    return;
  }
  const recipient = email.trim();
  const scope = createHash('sha256').update(JSON.stringify([parent, role, recipient, data.phone.trim()])).digest('hex');
  const secret = process.env.RESEND_API_KEY;
  const from = process.env.OTP_FROM_EMAIL;
  if (!requestCode && !/^\d{6}$/.test(String(data.otp ?? ''))) throw error(400, 'Verify the email with its six-digit code first.');
  if (!secret || !from) throw error(503, 'Email delivery is not configured. Contact the site administrator.');
  const proof = (nonce, code) => createHmac('sha256', secret).update(JSON.stringify([scope, nonce, code])).digest('hex');
  if (requestCode) {
    await limit('otp-parent:' + parent, 30);
    await limit('otp-email:' + recipient.toLowerCase(), 8);
    const nonce = randomUUID();
    const code = String(randomInt(1000000)).padStart(6, '0');
    await run('DELETE FROM member_email_codes WHERE expires<=?', now);
    const saved = await run(`INSERT INTO member_email_codes VALUES(?,?,?,?,?,5)
      ON CONFLICT(scope) DO UPDATE SET nonce=excluded.nonce, proof=excluded.proof, sent=excluded.sent,
      expires=excluded.expires, attempts=5 WHERE member_email_codes.sent<=?`,
      scope, nonce, proof(nonce,code), now, now+600000, now-60000);
    if (!saved.changes) throw error(429, 'Wait one minute before requesting another code.');
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method:'POST', headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},
        body:JSON.stringify({from,to:[recipient],subject:'Verify your AgriDoot account email',text:'Your AgriDoot verification code is '+code+'. It expires in 10 minutes.'}),
        signal:AbortSignal.timeout(10000)
      });
      if (!response.ok) throw Error();
    } catch {
      await run('DELETE FROM member_email_codes WHERE scope=? AND nonce=?',scope,nonce);
      throw error(503, 'Email delivery failed. Please try again.');
    }
    return {challenge:nonce};
  }
  const nonce = typeof data.challenge==='string' ? data.challenge : '';
  const candidate = proof(nonce,String(data.otp));
  const where = 'scope=? AND nonce=? AND attempts>0 AND expires>?';
  await run('UPDATE member_email_codes SET attempts=attempts-1 WHERE '+where+' AND proof<>?',scope,nonce,now,candidate);
  const consumed = await run('DELETE FROM member_email_codes WHERE '+where+' AND proof=?',scope,nonce,now,candidate);
  if (!consumed.changes) throw error(400, 'Code is incorrect, expired or already used. Request a new code if needed.');
}
