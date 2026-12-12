// Which ways of signing in this deployment offers, from its environment variables.
// Kept free of database and auth imports so pages can call it cheaply.
export interface SignInMethods {
  google: boolean
  github: boolean
  // Email codes need a sender on a domain verified in Resend. With Resend's shared
  // onboarding@resend.dev sender, codes only reach the Resend account owner, so they stay off.
  emailCode: boolean
  // Email and password needs no email sending, so it's on by default. Without a sender there's no
  // password reset or email check, so EMAIL_PASSWORD=off turns it off.
  password: boolean
}

export const MIN_PASSWORD_LENGTH = 10

export function signInMethods(): SignInMethods {
  const env = process.env
  return {
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
    emailCode: Boolean(env.RESEND_API_KEY && env.RESEND_FROM),
    password: env.EMAIL_PASSWORD !== 'off',
  }
}
