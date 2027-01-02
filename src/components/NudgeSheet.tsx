import { useEffect, useRef, useState } from 'react'
import { goalBoard } from '../board'
import { nextDayWithRoom } from '../capacity'
import { dayKeyOf } from '../daily'
import { goalById } from '../goals'
import { momentum, openStepToday } from '../nudges'
import { snooze } from '../push'
import { goalHorizon } from '../roadmap'
import { useStore } from '../store'
import { plainText } from '../text'
import type { DayKey } from '../types'
import { toISODate } from '../week'

const DAY_SHORT: Record<Exclude<DayKey, 'notes'>, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', weekend: 'Weekend' }

/** The screen a tapped notification opens: refocus on your why, then act in one tap (full step, minimum version, move, or snooze). */
export function NudgeSheet() {
  const [params] = useState(() => new URLSearchParams(window.location.search))
  const goalId = params.get('nudge')
  const data = useStore((s) => s.data)
  const [open, setOpen] = useState(!!goalId)
  const [said, setSaid] = useState('')
  const didAction = useRef(false)
  const now = new Date()
  const today = toISODate(now)
  const day = dayKeyOf(now)
  const board = goalId ? goalBoard(data, goalId, today) : undefined
  const step = goalId ? openStepToday(data, goalId, now) : undefined
  const roomDay = step ? nextDayWithRoom(data.week, data.settings, day, step.minutes ?? 30) : undefined

  const done = () => {
    if (!step) {
      setSaid('No open step on today for this goal.')
      return
    }
    useStore.getState().updateBlock({ kind: 'day', day }, step.id, { done: true })
    setSaid('Done. Nice one.')
  }
  const doMin = () => {
    if (!step) {
      setSaid('No open step on today for this goal.')
      return
    }
    useStore.getState().updateBlock({ kind: 'day', day }, step.id, { done: true, minDone: true })
    setSaid('Smallest version counted. Streak protected.')
  }
  const moveLater = () => {
    if (!step || !roomDay || roomDay === 'notes') return
    useStore.getState().moveBlock({ kind: 'day', day }, step.id, { kind: 'day', day: roomDay })
    setSaid(`Moved to ${DAY_SHORT[roomDay]}. Rest easy.`)
  }
  const later = async () => {
    try {
      await snooze(board?.name ?? 'Your goal', step ? `Next: ${plainText(step.text)}` : 'Ready now?', goalId ?? undefined)
      setSaid('See you in 30 minutes.')
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e))
    }
  }

  // The buttons on the notification itself arrive as ?do=; ref guards against StrictMode double-fire.
  useEffect(() => {
    if (!goalId || didAction.current) return
    didAction.current = true
    window.history.replaceState(window.history.state, '', window.location.pathname)
    const action = params.get('do')
    if (action === 'done') done()
    if (action === 'min') doMin()
    if (action === 'snooze') void later()
  }, [])

  useEffect(() => {
    if (!open || !board) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, board])

  if (!open || !board || !goalId) return null
  const { streak } = momentum(data, goalId, today)
  const why = plainText(goalById(data, goalId)?.block.detail ?? '')
  const horizon = goalHorizon(board.daysLeft)
  const reward = board.rewards[0]?.title

  return (
    <div className="nudge" role="dialog" aria-modal="true" aria-label={board.name}>
      <div className="nudge-body">
        <div className="nudge-meta">
          <span>{horizon === 'short' ? 'Short-term' : 'Long-term'}</span>
          {board.daysLeft !== undefined && <span>{board.daysLeft >= 0 ? `${board.daysLeft}d left` : 'Past target'}</span>}
        </div>
        <h2 className="nudge-title">{streak >= 2 ? `${streak} in a row.` : board.name}</h2>
        {streak >= 2 && <p className="nudge-sub">{board.name}</p>}
        <div className="nudge-stat">
          <strong>{Math.round(board.progress * 100)}%</strong>
          <span>{reward ? `of the way to ${reward}` : 'of the way there'}</span>
        </div>
        {why && (
          <div className="nudge-why">
            <span>Why you started</span>
            <p>{why}</p>
          </div>
        )}
        <p role="status">{said || (step ? `Next: ${plainText(step.text)}` : '')}</p>
        {step && (
          <>
            <button type="button" className="primary-btn" autoFocus onClick={done}>
              Mark today’s step done
            </button>
            <button type="button" className="ghost-btn nudge-min" onClick={doMin}>
              {step.min ? `Just do minimum: ${plainText(step.min)}` : 'Count 10-minute minimum'}
            </button>
            <div className="nudge-row">
              {roomDay && roomDay !== 'notes' && (
                <button type="button" className="ghost-btn" onClick={moveLater}>
                  Move → {DAY_SHORT[roomDay]}
                </button>
              )}
              <button type="button" className="ghost-btn" onClick={() => void later()}>
                Snooze 30m
              </button>
            </div>
          </>
        )}
        <button type="button" className="ghost-btn" autoFocus={!step} onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </div>
  )
}
