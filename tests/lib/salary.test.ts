import { formatSalary, salaryBelowMinimum, toAnnual, normalisePeriod, normaliseCurrency, currencyForCountry, currencySymbol } from '@/lib/salary'

describe('salary helpers', () => {
  test('maps countries to currencies, defaulting to rand', () => {
    expect(currencyForCountry('za')).toBe('ZAR')
    expect(currencyForCountry('GB')).toBe('GBP')
    expect(currencyForCountry(null)).toBe('ZAR')
  })

  test('normalises periods and currency codes from sources', () => {
    expect(normalisePeriod('YEAR')).toBe('year')
    expect(normalisePeriod('monthly')).toBe('month')
    expect(normalisePeriod('weird')).toBeNull()
    expect(normaliseCurrency('usd')).toBe('USD')
    expect(normaliseCurrency('dollars')).toBeNull()
    expect(currencySymbol('ZAR')).toBe('R')
    expect(currencySymbol(null)).toBeNull()
  })

  test('annualises monthly and hourly pay', () => {
    expect(toAnnual(50000, 'month')).toBe(600000)
    expect(toAnnual(100, 'hour')).toBe(208000)
    expect(toAnnual(50000, null)).toBeNull()
  })

  test('formats with currency and period', () => {
    expect(formatSalary({ min: 45000, max: 60000, currency: 'ZAR', period: 'month' })).toBe('R45,000 to R60,000/mo')
    expect(formatSalary({ min: 120000, max: null, currency: 'USD', period: 'year' })).toBe('$120,000/yr')
    expect(formatSalary({ min: null, max: null, currency: 'USD', period: 'year' })).toBeNull()
  })

  test('only calls a salary too low when it can be compared', () => {
    // R40k a month is R480k a year: well under a R700k minimum
    expect(salaryBelowMinimum({ min: 40000, currency: 'ZAR', period: 'month' }, 700000, 'ZAR')).toBe(true)
    // The old check compared R40k a month with R700k a year directly; a R60k a month job is fine
    expect(salaryBelowMinimum({ min: 60000, currency: 'ZAR', period: 'month' }, 700000, 'ZAR')).toBe(false)
    // Dollars against a rand minimum can't be compared, so the AI weighs it instead
    expect(salaryBelowMinimum({ min: 30000, currency: 'USD', period: 'year' }, 700000, 'ZAR')).toBeNull()
    expect(salaryBelowMinimum({ min: 30000, currency: 'ZAR', period: null }, 700000, 'ZAR')).toBeNull()
  })
})
