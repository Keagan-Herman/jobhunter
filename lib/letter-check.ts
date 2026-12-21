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
