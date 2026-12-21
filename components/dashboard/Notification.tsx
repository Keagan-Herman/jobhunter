import React, { useEffect, useState } from 'react'

export type NotificationType = 'success' | 'error' | 'info'

interface NotificationProps {
  message: string
  type: NotificationType
  onClose: () => void
  duration?: number
}

export function Notification({ message, type, onClose, duration = 5000 }: NotificationProps) {
  const [isVisible, setIsVisible] = useState(true)

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(false)
      setTimeout(onClose, 500) // Allow for fade-out animation
    }, duration)

    return () => clearTimeout(timer)
  }, [duration, onClose])

  const styles = {
    success: {
      bg: 'bg-[#2b6777]/5',
      border: 'border-[#2b6777]/20',
      text: 'text-info',
      accent: 'bg-[#2b6777]'
    },
    error: {
      bg: 'bg-[#bc243c]/5',
      border: 'border-[#bc243c]/20',
      text: 'text-danger',
      accent: 'bg-[#bc243c]'
    },
    info: {
      bg: 'bg-[#c5a059]/5',
      border: 'border-[#c5a059]/20',
      text: 'text-accent-ink',
      accent: 'bg-[#c5a059]'
    }
  }

  const currentStyle = styles[type]

  return (
    // Bottom left with a solid backing: top right covered the job panel's close button and bottom
    // right its Skip button
    <div className={`fixed bottom-8 left-8 right-8 sm:right-auto sm:max-w-md z-[60] bg-surface-1 rounded-sm shadow-lg transition-[transform,opacity] duration-500 ${isVisible ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'}`}>
      <div role={type === 'error' ? 'alert' : 'status'} aria-live={type === 'error' ? 'assertive' : 'polite'} className={`flex items-center gap-4 px-6 py-4 rounded-sm border ${currentStyle.bg} ${currentStyle.border}`}>
        <div className={`w-2 h-2 ${currentStyle.accent} animate-pulse`} />
        <span className={`flex-1 text-[11px] font-mono font-bold uppercase tracking-[1.5px] leading-relaxed ${currentStyle.text}`}>
          {message}
        </span>
        <button
          aria-label="Dismiss notification"
          onClick={() => {
            setIsVisible(false)
            setTimeout(onClose, 500)
          }}
          className={`ml-4 text-[12px] font-mono hover:scale-110 transition-transform focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-current rounded-sm ${currentStyle.text}`}
        >
          ✕
        </button>
      </div>
    </div>
  )
}
