import { inventedNumbers, dropSentencesWith, numbersIn } from '@/lib/letter-check'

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
