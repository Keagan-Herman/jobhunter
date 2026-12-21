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
// each sentence that says something the sources don't back, with that sentence trimmed to what they do.
export interface UnsupportedClaim {
  sentence: string
  claim: string
  fixed: string
}

const WORD = /[a-z0-9#+.]+/g

function words(text: string): string[] {
  return (text.toLowerCase().match(WORD) || []).map(w => w.replace(/\.+$/, '')).filter(Boolean)
}

// A trimmed sentence may only reuse the original's words, plus a few joining words for grammar.
// Anything more and the "fix" could be adding a claim of its own, so the sentence is dropped instead.
export function onlyTrims(original: string, fixed: string, allowedNewWords = 3): boolean {
  const known = new Set(words(original))
  const fresh = words(fixed).filter(w => !known.has(w))
  return fresh.length <= allowedNewWords && words(fixed).length < words(original).length
}

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

// A trimmed sentence keeps the original's closing punctuation, so it doesn't run into the next one.
function endLike(original: string, fixed: string): string {
  if (!fixed) return fixed
  const end = original.match(/[.!?]["')\]]*$/)?.[0]
  if (!end || /[.!?]["')\]]*$/.test(fixed)) return fixed
  return fixed.replace(/[,;:\s]+$/, '') + end
}

// Applies the fact-check: each flagged sentence becomes its trimmed version when that only removes
// words and adds no figure, and is dropped otherwise. Sentences the model quoted wrongly are left alone.
export function applyFactCheck(letter: string, claims: UnsupportedClaim[], sources: string[]): string {
  if (!claims.length) return letter
  const paragraphs = letter.split(/\n{2,}/).map(p => sentences(p).map(s => s.trim()))
  for (const claim of claims) {
    const target = squash(claim.sentence)
    if (!target) continue
    const fixed = endLike(target, squash(claim.fixed || ''))
    const usable = fixed && onlyTrims(target, fixed) && inventedNumbers(fixed, sources).length === 0
    for (const paragraph of paragraphs) {
      for (let i = 0; i < paragraph.length; i++) {
        if (squash(paragraph[i]) === target) paragraph[i] = usable ? fixed : ''
      }
    }
  }
  return paragraphs
    .map(p => p.filter(Boolean).join(' ').trim())
    .filter(Boolean)
    .join('\n\n')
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
          claim: { type: 'string' },
          fixed: { type: 'string' }
        },
        required: ['sentence', 'claim', 'fixed'],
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
- fixed: the same sentence with only the unsupported part removed, adding no new words or facts, or an empty string if nothing true is left

Return an empty list when every claim is supported.
`.trim()
}
