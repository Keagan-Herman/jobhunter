import {
  detectSeniority,
  detectWorkStyle,
  calculateStackOverlap,
  extractStack,
  getCountryName
} from '@/lib/profile'

describe('profile utilities', () => {
  describe('detectSeniority', () => {
    test('detects junior roles', () => {
      expect(detectSeniority('Junior Developer')).toBe('junior')
      expect(detectSeniority('Graduate Engineer')).toBe('junior')
      expect(detectSeniority('Entry Level Analyst')).toBe('junior')
    })

    test('detects senior roles', () => {
      expect(detectSeniority('Senior Developer')).toBe('senior')
      expect(detectSeniority('Lead Engineer')).toBe('senior')
      expect(detectSeniority('Principal Architect')).toBe('senior')
    })

    test('detects executive roles', () => {
      expect(detectSeniority('Head of Engineering')).toBe('executive')
      expect(detectSeniority('Director of Product')).toBe('executive')
      expect(detectSeniority('VP of Sales')).toBe('executive')
    })

    test('defaults to mid', () => {
      expect(detectSeniority('Software Developer')).toBe('mid')
      expect(detectSeniority('Full Stack Engineer')).toBe('mid')
    })
  })

  describe('detectWorkStyle', () => {
    test('detects fully remote', () => {
      expect(detectWorkStyle('This is a fully remote position')).toBe('fully remote')
      expect(detectWorkStyle('100% remote working')).toBe('fully remote')
      expect(detectWorkStyle('Work from anywhere')).toBe('fully remote')
    })

    test('detects hybrid', () => {
      expect(detectWorkStyle('We offer hybrid work options')).toBe('hybrid')
    })

    test('detects on-site', () => {
      expect(detectWorkStyle('Working on-site in London')).toBe('on-site')
      expect(detectWorkStyle('In office 5 days a week')).toBe('on-site')
      expect(detectWorkStyle('In-office environment')).toBe('on-site')
    })

    test('returns unspecified', () => {
      expect(detectWorkStyle('Great job opportunity')).toBe('unspecified')
    })
  })

  describe('calculateStackOverlap', () => {
    test('calculates correct overlap percentage', () => {
      const jobStack = ['React', 'TypeScript', 'Node.js']
      const userSkills = ['react', 'typescript', 'python']
      expect(calculateStackOverlap(jobStack, userSkills)).toBe(67)
    })

    test('returns 0 if no match', () => {
      const jobStack = ['Java']
      const userSkills = ['Python']
      expect(calculateStackOverlap(jobStack, userSkills)).toBe(0)
    })

    test('returns 0 if empty inputs', () => {
      expect(calculateStackOverlap([], [])).toBe(0)
      expect(calculateStackOverlap(['React'], [])).toBe(0)
      expect(calculateStackOverlap([], ['React'])).toBe(0)
    })

    test('handles 100% overlap', () => {
      expect(calculateStackOverlap(['React'], ['React'])).toBe(100)
    })
  })

  describe('extractStack', () => {
    test('extracts keywords from description', () => {
      const desc = 'We use React, TypeScript and Node.js with a PostgreSQL database on AWS.'
      const stack = extractStack(desc)
      expect(stack).toContain('React')
      expect(stack).toContain('TypeScript')
      expect(stack).toContain('Node.js')
      expect(stack).toContain('PostgreSQL')
      expect(stack).toContain('AWS')
      expect(stack).not.toContain('Python')
    })

    test('is case insensitive', () => {
      const desc = 'react and typescript'
      const stack = extractStack(desc)
      expect(stack).toContain('React')
      expect(stack).toContain('TypeScript')
    })
  })

  describe('extractStack word boundaries', () => {
    const prose = 'We offer a good salary and interest in clean code. Our JavaScript team works through Google Cloud, responsive design and an excellent culture, from shared office space. Express your ideas.'

    test('does not read "good" as Go', () => {
      expect(extractStack(prose)).not.toContain('Go')
    })

    test('does not read "JavaScript" as Java', () => {
      expect(extractStack(prose)).not.toContain('Java')
    })

    test('does not read "through" as HR', () => {
      expect(extractStack(prose)).not.toContain('HR')
    })

    test('does not read "interest" as REST', () => {
      expect(extractStack(prose)).not.toContain('REST')
    })

    test('does not read "clean" as Lean', () => {
      expect(extractStack(prose)).not.toContain('Lean')
    })

    test('does not read "excellent" as Excel', () => {
      expect(extractStack(prose)).not.toContain('Excel')
    })

    test('does not read "Express your ideas" as Express', () => {
      expect(extractStack(prose)).not.toContain('Express')
    })

    test('finds only JavaScript in ordinary prose', () => {
      expect(extractStack(prose)).toEqual(['JavaScript'])
    })

    test('does not read "react to" as React', () => {
      expect(extractStack('You will react to customer feedback')).not.toContain('React')
    })

    test('finds C# next to .NET', () => {
      expect(extractStack('C#/.NET developer')).toContain('C#')
    })

    test('finds .NET next to C#', () => {
      expect(extractStack('C#/.NET developer')).toContain('.NET')
    })

    test('finds Go in a skills list', () => {
      expect(extractStack('Skills: Go, Docker, Kubernetes')).toContain('Go')
    })

    test('finds Go written as Golang', () => {
      expect(extractStack('Strong Golang experience')).toContain('Go')
    })

    test('finds Express in a stack list', () => {
      expect(extractStack('Node.js, Express, MongoDB')).toContain('Express')
    })

    test('finds Lean when it means lean manufacturing', () => {
      expect(extractStack('Experience with lean manufacturing')).toContain('Lean')
    })

    test('finds PostgreSQL written as Postgres', () => {
      expect(extractStack('We run Postgres on RDS')).toContain('PostgreSQL')
    })
  })

  describe('calculateStackOverlap with differently written skills', () => {
    test('treats NodeJS, Postgres and c# as the same skills as the job', () => {
      expect(calculateStackOverlap(['Node.js', 'PostgreSQL', 'C#'], ['NodeJS', 'Postgres', 'c#'])).toBe(100)
    })
  })

  describe('detectSeniority word boundaries', () => {
    test('does not read "Leading" as lead', () => {
      expect(detectSeniority('Leading Edge Developer')).toBe('mid')
    })

    test('does not read "Overhead" as head', () => {
      expect(detectSeniority('Overhead Crane Operator')).toBe('mid')
    })
  })

  describe('getCountryName', () => {
    test('returns correct country name', () => {
      expect(getCountryName('za')).toBe('South Africa')
      expect(getCountryName('gb')).toBe('United Kingdom')
      expect(getCountryName('us')).toBe('United States')
    })

    test('defaults to South Africa', () => {
      expect(getCountryName('unknown')).toBe('South Africa')
    })
  })
})
