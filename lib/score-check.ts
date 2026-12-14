// How well the match scores agree with what the person actually did: applied or interviewing
// counts as "wanted", skipped as "not wanted". Their own choices are the labelled test set.

export interface DecidedJob {
  score: number | null
  status: string | null
  title: string
  company: string
}

export interface ScoreCheck {
  decided: number
  agreement: number | null // share of decisions on the same side of the threshold, 0 to 1
  averageWanted: number | null
  averageSkipped: number | null
  threshold: number
  disagreements: { title: string; company: string; score: number; status: string }[]
}

const WANTED = new Set(['applied', 'interviewing'])

function average(values: number[]): number | null {
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null
}

export function checkScores(jobs: DecidedJob[], threshold = 60, maxDisagreements = 5): ScoreCheck {
  const decided = jobs.filter((j): j is DecidedJob & { score: number; status: string } =>
    typeof j.score === 'number' && (WANTED.has(j.status || '') || j.status === 'skipped'))

  const wanted = decided.filter(j => WANTED.has(j.status))
  const skipped = decided.filter(j => j.status === 'skipped')
  const agrees = (j: { score: number; status: string }) => (j.score >= threshold) === WANTED.has(j.status)

  const disagreements = decided
    .filter(j => !agrees(j))
    .sort((a, b) => Math.abs(b.score - threshold) - Math.abs(a.score - threshold))
    .slice(0, maxDisagreements)
    .map(({ title, company, score, status }) => ({ title, company, score, status }))

  return {
    decided: decided.length,
    agreement: decided.length ? decided.filter(agrees).length / decided.length : null,
    averageWanted: average(wanted.map(j => j.score)),
    averageSkipped: average(skipped.map(j => j.score)),
    threshold,
    disagreements,
  }
}
