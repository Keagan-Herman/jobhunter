import { inventedNumbers, dropSentencesWith, numbersIn, dropClaimSentences, withoutClaimsNote } from '@/lib/letter-check'

const profile = 'Active users rose to 306 (up 512%). Improved load times by up to 50%. Diploma 2021-2023. Team of 12,000 users.'

describe('inventedNumbers', () => {
  test('finds figures that are not in any source', () => {
    expect(inventedNumbers('Users rose 512% and uptime was 99.9%. I cut latency by 30%.', [profile])).toEqual(['99.9', '30'])
  })
  test('accepts figures from the job listing too', () => {
    expect(inventedNumbers('Your 3+ years ask fits my 2023 diploma.', [profile, 'Requires 3+ years'])).toEqual([])
  })
  test('treats 12,000 and 12000 as the same figure', () => {
    expect(numbersIn('12,000 and 12000')).toEqual(new Set(['12000']))
    expect(inventedNumbers('About 12000 users.', [profile])).toEqual([])
  })
})

describe('dropSentencesWith', () => {
  const letter = 'I led the Urban X work. Users rose 512%. The site saw a 30-percent lift in signups.\n\nAt IOSYSTEMS I cut load times by 50%. I also hit 99.9% uptime. I would like to talk next week.'
  test('removes only sentences holding invented figures and keeps paragraphs', () => {
    expect(dropSentencesWith(letter, ['30', '99.9'])).toBe(
      'I led the Urban X work. Users rose 512%.\n\nAt IOSYSTEMS I cut load times by 50%. I would like to talk next week.'
    )
  })
  test('leaves the letter alone when nothing is invented', () => {
    expect(dropSentencesWith(letter, [])).toBe(letter)
  })
})

describe('dropClaimSentences', () => {
  const letter = 'I lead a UK screening platform with two-factor sign-in. I mentor junior engineers on Git and testing.\n\nAt IOSYSTEMS I was sole developer on two systems. The architecture reduced release friction. I would like to talk next week.'

  test('removes each flagged sentence whole and keeps paragraphs', () => {
    expect(dropClaimSentences(letter, [
      { sentence: 'I mentor junior engineers on Git and testing.', claim: 'mentoring' },
      { sentence: 'The architecture reduced release friction.', claim: 'reduced release friction' }
    ])).toBe('I lead a UK screening platform with two-factor sign-in.\n\nAt IOSYSTEMS I was sole developer on two systems. I would like to talk next week.')
  })

  test('matches across spacing and ignores a sentence the checker misquoted', () => {
    expect(dropClaimSentences(letter, [{ sentence: 'Something not in the letter.', claim: 'x' }])).toBe(letter)
    expect(dropClaimSentences(letter, [{ sentence: ' I mentor  junior engineers on Git and testing. ', claim: 'm' }])).not.toContain('mentor')
  })

  test('keeps the letter as is when nothing is flagged', () => {
    expect(dropClaimSentences(letter, [])).toBe(letter)
  })
})

describe('withoutClaimsNote', () => {
  test('lists the claims to leave out', () => {
    const note = withoutClaimsNote([{ sentence: 's', claim: 'mentoring junior engineers' }, { sentence: 't', claim: 'reduced release friction' }])
    expect(note).toContain('"mentoring junior engineers"; "reduced release friction"')
    expect(note).toContain('do not replace them')
  })
})
