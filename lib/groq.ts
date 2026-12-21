import Groq from 'groq-sdk'
import { withRetry } from './retry'
import { withTimeout } from './timeout'
import { withDeadlineRetry } from './deadline-retry'

// llama-3.3-70b-versatile was retired by Groq; gpt-oss is a reasoning model, so keep effort low to leave token budget for the answer
// Groq rate limits tokens per minute PER MODEL: structured work (scoring, CV parsing) uses the faster 20b model
// so it does not eat the 120b quota that streamed cover letters need.
const MODEL = 'openai/gpt-oss-120b'
const FAST_MODEL = 'openai/gpt-oss-20b'

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY || 'dummy-key-for-build'
})

export async function generateContent(prompt: string): Promise<string> {
  return withRetry(
    async () => {
      const response = await withTimeout(
        groq.chat.completions.create({
          model: FAST_MODEL,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 1500,
          reasoning_effort: 'low'
        }),
        10000,
        'Groq API call'
      )
      return response.choices[0]?.message?.content || ''
    },
    3,
    1000,
    'generateContent'
  )
}

// Whole reply from the larger model, for text that is checked before anyone sees it (cover letters).
export async function generateText(prompt: string, options: { deadline?: number } = {}): Promise<string> {
  return withDeadlineRetry(
    async (timeoutMs) => {
      const response = await withTimeout(
        groq.chat.completions.create({
          model: MODEL,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 1500,
          reasoning_effort: 'low',
        }, { maxRetries: 0, timeout: timeoutMs }),
        timeoutMs,
        'Groq text call'
      )
      const content = response.choices[0]?.message?.content
      if (!content) throw new Error('Empty response from Groq')
      return content.trim()
    },
    { attempts: 3, attemptTimeoutMs: 25000, deadline: options.deadline, label: 'generateText' }
  )
}

export async function* streamContent(prompt: string): AsyncGenerator<string> {
  const stream = await groq.chat.completions.create({
    model: MODEL,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.3,
    max_tokens: 1500,
    reasoning_effort: 'low',
    stream: true,
  })

  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content || ''
    if (content) yield content
  }
}
// Structured output: Groq constrains the model to this JSON Schema (strict mode), so the reply always parses.
// Strict mode needs every property listed in `required` and `additionalProperties: false`.
export async function generateJson<T>(
  prompt: string,
  name: string,
  schema: Record<string, unknown>,
  options: { deadline?: number; model?: 'fast' | 'large' } = {}
): Promise<T> {
  // The SDK's own retries are off here: they would wait out rate limits without knowing the deadline.
  // With a deadline (a scan inside a 60s function), each attempt only gets the time left and a
  // rate limit is waited out only when another attempt still fits, so a scan can't run past the limit.
  return withDeadlineRetry(
    async (timeoutMs) => {
      const response = await withTimeout(
        groq.chat.completions.create({
          model: options.model === 'large' ? MODEL : FAST_MODEL,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.2,
          max_tokens: 1500,
          reasoning_effort: 'low',
          response_format: {
            type: 'json_schema',
            json_schema: { name, schema, strict: true }
          }
        }, { maxRetries: 0, timeout: timeoutMs }),
        timeoutMs,
        'Groq structured call'
      )
      const content = response.choices[0]?.message?.content
      if (!content) throw new Error('Empty response from Groq')
      return JSON.parse(content) as T
    },
    { attempts: 3, attemptTimeoutMs: 15000, deadline: options.deadline, label: 'generateJson' }
  )
}
