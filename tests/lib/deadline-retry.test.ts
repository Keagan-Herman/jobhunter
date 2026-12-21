import { withDeadlineRetry, rateLimitWaitMs, DeadlineError, MIN_ATTEMPT_MS } from '@/lib/deadline-retry'

// A fake clock: sleeping and each attempt move time forward instead of waiting
function clock(start = 0) {
  let time = start
  return {
    now: () => time,
    sleep: async (ms: number) => { time += ms },
    advance: (ms: number) => { time += ms },
  }
}

const rateLimited = (retryAfter: string) => Object.assign(new Error('429 Rate limit reached'), { status: 429, headers: { 'retry-after': retryAfter } })

beforeEach(() => { jest.spyOn(console, 'log').mockImplementation(() => {}) })
afterEach(() => { jest.restoreAllMocks() })

describe('rateLimitWaitMs', () => {
  test('reads Retry-After in seconds', () => {
    expect(rateLimitWaitMs(rateLimited('7'))).toBe(7000)
  })
  test('reads headers with a get method', () => {
    expect(rateLimitWaitMs({ status: 429, headers: { get: (key: string) => (key === 'retry-after' ? '1.5' : null) } })).toBe(1500)
  })
  test("falls back to Groq's 'try again in' message", () => {
    expect(rateLimitWaitMs(new Error('429 {"message":"Rate limit reached. Please try again in 7.66s"}'))).toBe(7660)
    expect(rateLimitWaitMs(new Error('Rate limit reached. Please try again in 450ms'))).toBe(450)
  })
  test('is null for other errors', () => {
    expect(rateLimitWaitMs(new Error('Groq structured call timed out after 15000ms'))).toBeNull()
    expect(rateLimitWaitMs(null)).toBeNull()
  })
})

describe('withDeadlineRetry', () => {
  test('returns the first success', async () => {
    const fn = jest.fn().mockResolvedValue('ok')
    await expect(withDeadlineRetry(fn)).resolves.toBe('ok')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  test('waits out a rate limit when another attempt fits before the deadline', async () => {
    const c = clock()
    const fn = jest.fn()
      .mockRejectedValueOnce(rateLimited('2'))
      .mockResolvedValue('ok')
    await expect(withDeadlineRetry(fn, { deadline: 30_000, now: c.now, sleep: c.sleep })).resolves.toBe('ok')
    expect(fn).toHaveBeenCalledTimes(2)
    expect(c.now()).toBe(2000)
  })

  test('gives up at once when the rate limit wait would pass the deadline', async () => {
    const c = clock()
    const sleep = jest.fn(c.sleep)
    const fn = jest.fn().mockRejectedValue(rateLimited('20'))
    await expect(withDeadlineRetry(fn, { deadline: 15_000, now: c.now, sleep })).rejects.toThrow('429')
    expect(fn).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  test('gives each attempt only the time that is left', async () => {
    const c = clock()
    const timeouts: number[] = []
    const fn = jest.fn(async (timeoutMs: number) => {
      timeouts.push(timeoutMs)
      c.advance(timeoutMs)
      throw new Error('timed out')
    })
    await expect(withDeadlineRetry(fn, { deadline: 20_000, attemptTimeoutMs: 15_000, baseDelayMs: 1000, now: c.now, sleep: c.sleep })).rejects.toThrow('timed out')
    // First attempt gets 15s; after a 1s pause only 4s are left for the second
    expect(timeouts).toEqual([15_000, 4_000])
    expect(c.now()).toBeLessThanOrEqual(20_000)
  })

  test('does not start when too little time is left', async () => {
    const c = clock(30_000 - MIN_ATTEMPT_MS + 1)
    const fn = jest.fn()
    await expect(withDeadlineRetry(fn, { deadline: 30_000, now: c.now, sleep: c.sleep })).rejects.toBeInstanceOf(DeadlineError)
    expect(fn).not.toHaveBeenCalled()
  })

  test('without a deadline it retries like withRetry', async () => {
    const c = clock()
    const fn = jest.fn()
      .mockRejectedValueOnce(new Error('fail'))
      .mockRejectedValueOnce(new Error('fail'))
      .mockResolvedValue('ok')
    await expect(withDeadlineRetry(fn, { now: c.now, sleep: c.sleep })).resolves.toBe('ok')
    expect(fn).toHaveBeenCalledTimes(3)
  })
})
