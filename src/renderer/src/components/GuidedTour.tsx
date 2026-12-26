import { useCallback, useEffect, useMemo, useState } from 'react'
import { TOUR_STEPS, moveTourStep } from '../lib/tours'
import { CloseIcon, SparkIcon } from './icons'

interface GuidedTourProps {
  open: boolean
  onClose: (completed: boolean) => void
}

interface Rect {
  left: number
  top: number
  width: number
  height: number
}

const CARD_WIDTH = 340

export function GuidedTour({ open, onClose }: GuidedTourProps) {
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [cardPos, setCardPos] = useState({ left: 16, top: 80 })

  const step = TOUR_STEPS[index] ?? TOUR_STEPS[0]
  const total = TOUR_STEPS.length
  const isLast = index >= total - 1

  useEffect(() => {
    if (open) setIndex(0)
  }, [open])

  const measure = useCallback(() => {
    if (!open || !step) return
    const element = document.querySelector(step.target) as HTMLElement | null
    const bounds = element?.getBoundingClientRect()
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
      setRect(null)
      setCardPos({
        left: Math.max(12, window.innerWidth / 2 - CARD_WIDTH / 2),
        top: 90
      })
      return
    }
    const padded = {
      left: bounds.left - 6,
      top: bounds.top - 6,
      width: bounds.width + 12,
      height: bounds.height + 12
    }
    setRect(padded)

    let left = padded.left + padded.width + 18
    let top = Math.min(Math.max(12, padded.top), window.innerHeight - 240)
    if (left + CARD_WIDTH > window.innerWidth - 12) {
      left = Math.min(Math.max(12, padded.left), window.innerWidth - CARD_WIDTH - 12)
      const below = padded.top + padded.height + 14
      if (below + 220 < window.innerHeight) {
        top = below
      } else {
        top = Math.max(12, padded.top - 236)
      }
    }
    setCardPos({ left, top })
  }, [open, step])

  useEffect(() => {
    if (!open || !step) return
    const target = document.querySelector(step.target) as HTMLElement | null
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const frame = window.requestAnimationFrame(measure)
    const timer = window.setTimeout(measure, 120)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [index, measure, open, step])

  useEffect(() => {
    if (!open) return
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose(false)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        setIndex((current) => moveTourStep(current, 1, total))
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setIndex((current) => moveTourStep(current, -1, total))
      }
    }
    window.addEventListener('keydown', listener, true)
    return () => window.removeEventListener('keydown', listener, true)
  }, [onClose, open, total])

  const dots = useMemo(() => TOUR_STEPS.map((entry) => entry.id), [])

  if (!open || !step) return null

  return (
    <>
      {rect && (
        <div
          className="tour-highlight"
          style={{
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height
          }}
          aria-hidden="true"
        />
      )}
      <section
        className="guided-tour"
        role="dialog"
        aria-label="Guided tour"
        aria-live="polite"
        style={{ left: cardPos.left, top: cardPos.top, width: CARD_WIDTH }}
      >
        <header className="tour-head">
          <span className="tour-kicker">
            <SparkIcon /> Guided tour · {index + 1} of {total}
          </span>
          <button
            type="button"
            className="icon-button subtle"
            onClick={() => onClose(false)}
            aria-label="Skip guided tour"
            title="Skip tour"
          >
            <CloseIcon />
          </button>
        </header>
        <h3>{step.title}</h3>
        <p>{step.body}</p>
        <div className="tour-dots" aria-hidden="true">
          {dots.map((id, dotIndex) => (
            <span key={id} className={dotIndex === index ? 'is-active' : ''} />
          ))}
        </div>
        <footer className="tour-actions">
          <button
            type="button"
            className="ghost-button tiny"
            onClick={() => setIndex((current) => moveTourStep(current, -1, total))}
            disabled={index === 0}
          >
            Back
          </button>
          <span className="tour-spacer" />
          <button
            type="button"
            className="ghost-button tiny"
            onClick={() => onClose(false)}
          >
            Skip
          </button>
          <button
            type="button"
            className="primary-button tiny tour-next"
            onClick={() => {
              if (isLast) onClose(true)
              else setIndex((current) => moveTourStep(current, 1, total))
            }}
          >
            {isLast ? 'Finish' : 'Next'}
          </button>
        </footer>
      </section>
    </>
  )
}
