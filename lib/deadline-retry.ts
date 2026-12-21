// Retries for AI calls that must finish before a fixed time, such as the end of a Vercel function.
// Each attempt only gets the time that is left, a rate limit waits for the provider's Retry-After
// only when that wait still fits, and no attempt starts once too little time is left.
// Without a deadline it behaves like withRetry with a per-attempt timeout.

export const MIN_ATTEMPT_MS = 3_000

export interface DeadlineRetryOptions {
  attempts?: number
  attemptTimeoutMs?: number
  baseDelayMs?: number
  // Epoch milliseconds. No attempt starts, and no wait runs, past this time.
  deadline?: number
  label?: string
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

// Seconds or milliseconds to wait from a 429, read from the error the Groq SDK throws.
// Returns null when the error is not a rate limit.
export function rateLimitWaitMs(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null
  const e = err as { status?: unknown; headers?: unknown; message?: unknown }
  const message = typeof e.message === 'string' ? e.message : ''
  const isRateLimit = e.status === 429 || /^429\b/.test(message) || /rate limit/i.test(message)
  if (!isRateLimit) return null

  const header = readHeader(e.headers, 'retry-after')
  const seconds = header !== null ? Number(header) : NaN
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000)

  // Groq's message says "Please try again in 7.66s" or "in 450ms"
  const match = message.match(/try again in ([\d.]+)(ms|s)\b/i)
  if (match) {
    const value = Number(match[1])
    if (Number.isFinite(value)) return Math.ceil(match[2].toLowerCase() === 'ms' ? value : value * 1000)
  }
  return 2_000
}

function readHeader(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null
  const h = headers as { get?: (key: string) => string | null } & Record<string, unknown>
  if (typeof h.get === 'function') return h.get(name)
  const value = h[name] ?? h[name.toLowerCase()]
  return typeof value === 'string' ? value : null
}

export class DeadlineError extends Error {
  constructor(label: string) {
    super(`${label} stopped: not enough time left`)
    this.name = 'DeadlineError'
  }
}

export async function withDeadlineRetry<T>(
  fn: (timeoutMs: number) => Promise<T>,
  options: DeadlineRetryOptions = {}
): Promise<T> {
  const {
    attempts = 3,
    attemptTimeoutMs = 15_000,
    baseDelayMs = 1_000,
    deadline,
    label = 'operation',
    now = Date.now,
    sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
  } = options

  let lastError: unknown = new DeadlineError(label)
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const remaining = deadline === undefined ? Infinity : deadline - now()
    if (remaining < MIN_ATTEMPT_MS) throw attempt === 1 ? new DeadlineError(label) : lastError

    try {
      return await fn(Math.min(attemptTimeoutMs, remaining))
    } catch (err: unknown) {
      lastError = err
      const message = err instanceof Error ? err.message : String(err)
      console.log(`[RETRY] ${label} failed (attempt ${attempt}/${attempts}): ${message.slice(0, 80)}`)
      if (attempt === attempts) break

      const wait = rateLimitWaitMs(err) ?? baseDelayMs * attempt
      // Only wait when an attempt can still run afterwards
      if (deadline !== undefined && now() + wait + MIN_ATTEMPT_MS > deadline) break
      await sleep(wait)
    }
  }
  throw lastError
}
