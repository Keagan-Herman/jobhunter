import Groq from 'groq-sdk'
import { withRetry } from './retry'
import { withTimeout } from './timeout'

// llama-3.3-70b-versatile was retired by Groq; gpt-oss is a reasoning model, so keep effort low to leave token budget for the answer
const MODEL = 'openai/gpt-oss-120b'

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY || 'dummy-key-for-build'
})

export async function generateContent(prompt: string): Promise<string> {
  return withRetry(
    async () => {
      const response = await withTimeout(
        groq.chat.completions.create({
          model: MODEL,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 1500,
          reasoning_effort: 'low'
        }),
        15000,
        'Groq API call'
      )
      return response.choices[0]?.message?.content || ''
    },
    3,
    1000,
    'generateContent'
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