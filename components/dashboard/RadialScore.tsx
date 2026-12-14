import React from 'react'

// score is null when the job has not been scored: the ring stays empty and shows a dash.
export function RadialScore({ score, size = 54 }: { score: number | null, size?: number }) {
  const radius = (size - 10) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - ((score ?? 0) / 100) * circumference

  // Color logic based on score
  const color = score === null ? '#8a8a80' : score >= 85 ? '#2b6777' : score >= 70 ? '#c5a059' : '#bc243c'

  return (
    <div className="relative flex items-center justify-center transition-transform duration-500 hover:scale-110" style={{ width: size, height: size }}>
      <svg className="transform -rotate-90" width={size} height={size}>
        {/* Background Track */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#e2e2d9"
          strokeWidth="4"
          fill="transparent"
        />
        {/* Progress Circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth="4"
          fill="transparent"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="square"
          className="transition-all duration-1000 ease-out"
          style={{ filter: `drop-shadow(0 0 8px ${color}40)` }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-[10px] font-mono font-bold" style={{ color }} title={score === null ? 'Not scored yet' : undefined}>
          {score === null ? '–' : `${score}%`}
        </span>
      </div>
    </div>
  )
}
