// Cover letters go out under the candidate's name, so a figure the model made up ("a 30% lift",
// "12k users") is worse than no figure. These checks find numbers in a letter that appear in
// none of its sources (the profile and the job listing) and remove the sentences that carry them.

// Digits with optional separators: 3, 3.5, 12,000, 99.9, 2023
const NUMBER = /\d+(?:[.,]\d+)*/g

function normalise(num: string): string {
  // "12,000" and "12000" are the same figure; keep decimals as written
  return num.replace(/,(?=\d{3}\b)/g, '')
}

export function numbersIn(text: string): Set<string> {
  return new Set((text.match(NUMBER) || []).map(normalise))
}

// Numbers in the letter that none of the sources contain.
export function inventedNumbers(letter: string, sources: string[]): string[] {
  const known = numbersIn(sources.join('\n'))
  return [...numbersIn(letter)].filter(n => !known.has(n))
}

// Splits on sentence ends while keeping paragraphs: ". " followed by a capital, or a line break.
function sentences(paragraph: string): string[] {
  return paragraph.split(/(?<=[.!?])\s+(?=[A-Z"'(])/)
}

// Drops every sentence that holds one of the given numbers, keeping paragraph breaks.
export function dropSentencesWith(letter: string, numbers: string[]): string {
  if (!numbers.length) return letter
  const bad = new Set(numbers)
  return letter
    .split(/\n{2,}/)
    .map(paragraph => sentences(paragraph).filter(s => ![...numbersIn(s)].some(n => bad.has(n))).join(' ').trim())
    .filter(Boolean)
    .join('\n\n')
}

// A second pass for claims in words ("mentored junior engineers", "led a team of five"): a model lists
// each sentence that says something the sources don't back. The letter is then rewritten without those
// claims, and any flagged sentence that is still there is removed whole, which keeps the grammar intact.
export interface UnsupportedClaim {
  sentence: string
  claim: string
}

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

// Drops each flagged sentence, keeping paragraph breaks. Sentences the model quoted wrongly are left alone.
export function dropClaimSentences(letter: string, claims: UnsupportedClaim[]): string {
  const targets = new Set(claims.map(c => squash(c.sentence)).filter(Boolean))
  if (!targets.size) return letter
  return letter
    .split(/\n{2,}/)
    .map(paragraph => sentences(paragraph).filter(s => !targets.has(squash(s))).join(' ').trim())
    .filter(Boolean)
    .join('\n\n')
}

// Added to the writing prompt when the check found claims, so the next draft leaves them out.
export function withoutClaimsNote(claims: UnsupportedClaim[]): string {
  return `Your previous draft made claims that CANDIDATE DATA does not support: ${claims.map(c => `"${c.claim}"`).join('; ')}. ` +
    'Write the letter again without them, and do not replace them with any other claim, result or technology that CANDIDATE DATA does not state.'
}

export const FACT_CHECK_SCHEMA = {
  type: 'object',
  properties: {
    unsupported: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sentence: { type: 'string' },
          claim: { type: 'string' }
        },
        required: ['sentence', 'claim'],
        additionalProperties: false
      }
    }
  },
  required: ['unsupported'],
  additionalProperties: false
}

export function factCheckPrompt(letter: string, candidateData: string): string {
  return `
You check cover letters before a candidate sends them under their own name.

CANDIDATE DATA (the only source of truth about the candidate):
${candidateData}

COVER LETTER:
${letter}

Find every sentence in the letter that claims something about the candidate that CANDIDATE DATA does not support. Check each of these:
- roles, titles, responsibilities, team sizes, mentoring, managing or leading people
- employers, clients, projects and certifications
- which technologies were used on which project: a skill listed in CANDIDATE DATA does not mean it was used on a particular project unless the data links them
- outcomes and impact: "reduced release friction", "improved reliability", "cut costs", "increased adoption" and the like count only when CANDIDATE DATA states that result
- numbers, figures and scale ("UK-wide", "thousands of users")

Statements about the target company, enthusiasm, and the closing request for a conversation are fine. Plain rewording that keeps the same meaning as CANDIDATE DATA is fine; anything that adds to it is not.

For each unsupported sentence return:
- sentence: the sentence copied exactly from the letter
- claim: the part that is not supported, in a few words

Return an empty list when every claim is supported.
`.trim()
}
