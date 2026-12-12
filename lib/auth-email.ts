// Pure: the sign-in code email. Kept apart from lib/auth.ts so it can be unit tested without the
// database or Better Auth.
export function buildSignInCodeEmail(code: string): { subject: string; html: string; text: string } {
  const safe = code.replace(/[^0-9A-Za-z]/g, '')
  return {
    subject: `${safe} is your JobHunter sign-in code`,
    html: `
  <div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#fafaf7;color:#1a1a17;">
    <h1 style="font-size:20px;margin:0 0 12px;">JobHunter</h1>
    <p style="font-size:14px;margin:0 0 16px;">Your sign-in code is:</p>
    <p style="font-size:32px;font-weight:700;letter-spacing:6px;font-family:monospace;margin:0 0 16px;">${safe}</p>
    <p style="font-size:13px;color:#6b6b63;margin:0;">It works for 10 minutes. If you didn't ask for it, you can ignore this email.</p>
  </div>`,
    text: `Your JobHunter sign-in code is ${safe}. It works for 10 minutes. If you didn't ask for it, you can ignore this email.`,
  }
}
