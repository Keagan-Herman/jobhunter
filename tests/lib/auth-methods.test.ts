import { signInMethods } from '@/lib/auth-methods'

const KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'RESEND_API_KEY', 'RESEND_FROM', 'EMAIL_PASSWORD']

describe('signInMethods', () => {
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const key of KEYS) {
      saved[key] = process.env[key]
      delete process.env[key]
    }
  })

  afterEach(() => {
    for (const key of KEYS) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  })

  it('offers only email and password when no keys are set', () => {
    expect(signInMethods()).toEqual({ google: false, github: false, emailCode: false, password: true })
  })

  it('needs both keys before a provider is offered', () => {
    process.env.GOOGLE_CLIENT_ID = 'id'
    process.env.GITHUB_CLIENT_ID = 'id'
    process.env.GITHUB_CLIENT_SECRET = 'secret'
    expect(signInMethods()).toEqual({ google: false, github: true, emailCode: false, password: true })
  })

  it('keeps email codes off without a sender on a verified domain', () => {
    process.env.RESEND_API_KEY = 'key'
    expect(signInMethods().emailCode).toBe(false)
    process.env.RESEND_FROM = 'JobHunter <jobs@example.com>'
    expect(signInMethods().emailCode).toBe(true)
  })

  it('turns email and password off with EMAIL_PASSWORD=off', () => {
    process.env.EMAIL_PASSWORD = 'off'
    expect(signInMethods().password).toBe(false)
  })
})
