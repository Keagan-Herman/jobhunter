import { buildSignInCodeEmail } from '@/lib/auth-email'

describe('buildSignInCodeEmail', () => {
  test('puts the code in the subject', () => {
    expect(buildSignInCodeEmail('123456').subject).toBe('123456 is your JobHunter sign-in code')
  })

  test('puts the code in the plain text', () => {
    expect(buildSignInCodeEmail('123456').text).toContain('123456')
  })

  test('strips anything that is not a letter or digit', () => {
    expect(buildSignInCodeEmail('12<b>34').html).not.toContain('<b>')
  })
})
