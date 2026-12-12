import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { emailOTP } from 'better-auth/plugins'
import { nextCookies } from 'better-auth/next-js'
import { expo } from '@better-auth/expo'
import { Resend } from 'resend'
import { db } from '@/lib/db'
import { authUser, authSession, authAccount, authVerification, authRateLimit } from '@/lib/db/schema'
import { buildSignInCodeEmail } from '@/lib/auth-email'

import { authEnabled } from '@/lib/auth-enabled'
import { signInMethods, MIN_PASSWORD_LENGTH } from '@/lib/auth-methods'

export { authEnabled }

// The phone app (see the companion app plan) opens links with this scheme.
const APP_SCHEME = process.env.APP_SCHEME || 'jobhunter://'


function createAuth() {
  const methods = signInMethods()
  return betterAuth({
    appName: 'JobHunter',
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: {
        user: authUser,
        session: authSession,
        account: authAccount,
        verification: authVerification,
        rateLimit: authRateLimit,
      },
    }),
    trustedOrigins: [APP_SCHEME],
    // Each provider is only switched on when both of its keys are set.
    // Redirect URLs to register: <site>/api/auth/callback/google and <site>/api/auth/callback/github.
    socialProviders: {
      ...(methods.google ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID as string,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
          prompt: 'select_account' as const,
        },
      } : {}),
      ...(methods.github ? {
        github: {
          clientId: process.env.GITHUB_CLIENT_ID as string,
          clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
        },
      } : {}),
    },
    // Email addresses aren't checked (that needs a sender on a domain), so a password account's email
    // stays unverified. Better Auth then refuses to join a Google or GitHub sign-in onto it (its
    // accountLinking.requireLocalEmailVerified defaults to true; don't turn it off), so nobody can
    // sign up with someone else's email and get into their account when the real owner uses Google.
    emailAndPassword: {
      enabled: methods.password,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 60, // 60 days: a job search runs for months
      updateAge: 60 * 60 * 24,
    },
    // Kept in the database because serverless instances don't share memory.
    rateLimit: {
      enabled: process.env.NODE_ENV === 'production',
      storage: 'database',
    },
    plugins: [
      ...(methods.emailCode ? [emailOTP({
        otpLength: 6,
        expiresIn: 10 * 60,
        storeOTP: 'hashed',
        async sendVerificationOTP({ email, otp }) {
          const { subject, html, text } = buildSignInCodeEmail(otp)
          const resend = new Resend(process.env.RESEND_API_KEY)
          // Awaited on purpose: on Vercel, work left running after the response can be cut off.
          const { error } = await resend.emails.send({
            from: process.env.RESEND_FROM as string,
            to: email,
            subject,
            html,
            text,
          })
          if (error) throw new Error(`Could not send the sign-in code: ${error.message}`)
        },
      })] : []),
      expo(),
      nextCookies(), // must stay last
    ],
  })
}

let instance: ReturnType<typeof createAuth> | undefined

// Built on first use, never at import: Better Auth checks the secret when it starts and fails in
// production without one, which would otherwise break every page that imports this file.
export function getAuth() {
  if (!authEnabled()) throw new Error('Accounts are off: BETTER_AUTH_SECRET is not set.')
  instance ??= createAuth()
  return instance
}
