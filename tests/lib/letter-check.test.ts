import { inventedNumbers, dropSentencesWith, numbersIn, applyFactCheck, onlyTrims } from '@/lib/letter-check'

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

describe('applyFactCheck', () => {
  const letter = 'I lead a UK screening platform with two-factor sign-in. I mentor junior engineers on Git and testing.\n\nAt IOSYSTEMS I was sole developer on two systems, steering a cross-functional team of five. I would like to talk next week.'

  test('swaps a flagged sentence for its trimmed version', () => {
    const out = applyFactCheck(letter, [{
      sentence: 'At IOSYSTEMS I was sole developer on two systems, steering a cross-functional team of five.',
      claim: 'steering a team of five',
      fixed: 'At IOSYSTEMS I was sole developer on two systems.'
    }], [profile])
    expect(out).toBe('I lead a UK screening platform with two-factor sign-in. I mentor junior engineers on Git and testing.\n\nAt IOSYSTEMS I was sole developer on two systems. I would like to talk next week.')
  })

  test('drops a sentence when nothing true is left', () => {
    const out = applyFactCheck(letter, [{ sentence: 'I mentor junior engineers on Git and testing.', claim: 'mentoring', fixed: '' }], [profile])
    expect(out).not.toContain('mentor')
    expect(out.startsWith('I lead a UK screening platform with two-factor sign-in.\n\n')).toBe(true)
  })

  test('drops the sentence when the "fix" adds new words or a figure', () => {
    const out = applyFactCheck(letter, [{
      sentence: 'I mentor junior engineers on Git and testing.',
      claim: 'mentoring',
      fixed: 'I coached 8 graduate developers through a Kubernetes migration.'
    }], [profile])
    expect(out).not.toContain('coached')
    expect(out).not.toContain('mentor')
  })

  test('ignores a sentence the checker misquoted and matches across spacing', () => {
    expect(applyFactCheck(letter, [{ sentence: 'Something not in the letter.', claim: 'x', fixed: '' }], [profile])).toBe(letter)
    const out = applyFactCheck(letter, [{ sentence: 'I mentor  junior engineers on Git and testing. ', claim: 'mentoring', fixed: '' }], [profile])
    expect(out).not.toContain('mentor')
  })

  test('keeps the full stop when the trimmed sentence drops it', () => {
    const out = applyFactCheck('I built REST APIs and mentored junior contributors. I am keen to talk.', [{
      sentence: 'I built REST APIs and mentored junior contributors.',
      claim: 'mentoring',
      fixed: 'I built REST APIs'
    }], [profile])
    expect(out).toBe('I built REST APIs. I am keen to talk.')
  })

  test('keeps the letter as is when nothing is flagged', () => {
    expect(applyFactCheck(letter, [], [profile])).toBe(letter)
  })
})

describe('onlyTrims', () => {
  test('accepts a shorter sentence built from the same words', () => {
    expect(onlyTrims('I built Docker services for the platform and CI pipelines.', 'I built CI pipelines.')).toBe(true)
  })
  test('rejects a rewrite that adds claims or is no shorter', () => {
    expect(onlyTrims('I built CI pipelines.', 'I built CI pipelines for a bank with Kubernetes and Terraform.')).toBe(false)
  })
})
