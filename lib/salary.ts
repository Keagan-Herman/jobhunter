// Salaries arrive in different currencies and periods depending on the source. Keep them as the
// source gave them, say so when showing them, and only compare against the candidate's minimum
// when the two are in the same currency.

export type SalaryPeriod = 'year' | 'month' | 'hour'

const COUNTRY_CURRENCY: Record<string, string> = {
  za: 'ZAR', gb: 'GBP', us: 'USD', au: 'AUD', ca: 'CAD', de: 'EUR', nl: 'EUR', fr: 'EUR',
  in: 'INR', nz: 'NZD', sg: 'SGD', br: 'BRL', pl: 'PLN', at: 'EUR', be: 'EUR', it: 'EUR', es: 'EUR', ch: 'CHF', mx: 'MXN',
}

const SYMBOLS: Record<string, string> = { ZAR: 'R', GBP: '£', USD: '$', EUR: '€', AUD: 'A$', CAD: 'C$', NZD: 'NZ$', INR: '₹', SGD: 'S$' }

// Hours in a full-time working year, used to compare an hourly rate with an annual minimum.
const HOURS_PER_YEAR = 2080

export function currencyForCountry(country: string | null | undefined): string {
  return COUNTRY_CURRENCY[(country || 'za').toLowerCase()] || 'ZAR'
}

export function normalisePeriod(raw: string | null | undefined): SalaryPeriod | null {
  const value = (raw || '').trim().toLowerCase()
  if (['year', 'yearly', 'annual', 'annually', 'yr'].includes(value)) return 'year'
  if (['month', 'monthly', 'mo'].includes(value)) return 'month'
  if (['hour', 'hourly', 'hr'].includes(value)) return 'hour'
  return null
}

export function normaliseCurrency(raw: string | null | undefined): string | null {
  const value = (raw || '').trim().toUpperCase()
  return /^[A-Z]{3}$/.test(value) ? value : null
}

export function toAnnual(amount: number, period: SalaryPeriod | null): number | null {
  if (!amount || !period) return null
  if (period === 'year') return amount
  if (period === 'month') return amount * 12
  return amount * HOURS_PER_YEAR
}

// True when the job pays clearly less than the minimum (more than 20% under), false when it doesn't,
// and null when the two can't be compared (no salary, unknown period, or a different currency).
export function salaryBelowMinimum(
  job: { min: number | null; currency: string | null; period: SalaryPeriod | null },
  minimumAnnual: number | null,
  minimumCurrency: string,
): boolean | null {
  if (!minimumAnnual || !job.min || !job.currency || job.currency !== minimumCurrency) return null
  const annual = toAnnual(job.min, job.period)
  if (annual === null) return null
  return annual < minimumAnnual * 0.8
}

const PERIOD_SUFFIX: Record<SalaryPeriod, string> = { year: '/yr', month: '/mo', hour: '/hr' }

// "R", "$", or the ISO code when there is no common symbol. Null for an unknown currency.
export function currencySymbol(currency: string | null | undefined): string | null {
  const code = normaliseCurrency(currency)
  return code ? SYMBOLS[code] || `${code} ` : null
}

function money(amount: number, currency: string): string {
  const symbol = SYMBOLS[currency]
  const value = Math.round(amount).toLocaleString('en-US')
  return symbol ? `${symbol}${value}` : `${currency} ${value}`
}

// "R45,000 to R60,000/mo", "$120,000/yr", or null when the listing gives no salary.
export function formatSalary(job: { min: number | null; max: number | null; currency: string | null; period: SalaryPeriod | null }): string | null {
  const { min, max } = job
  if (!min && !max) return null
  const currency = job.currency || 'ZAR'
  const suffix = job.period ? PERIOD_SUFFIX[job.period] : ''
  if (min && max && min !== max) return `${money(min, currency)} to ${money(max, currency)}${suffix}`
  return `${money((min || max) as number, currency)}${suffix}`
}
