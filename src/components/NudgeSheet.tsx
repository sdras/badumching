import { useEffect, useState } from 'react'
import { goalBoard } from '../board'
import { dayKeyOf } from '../daily'
import { goalById } from '../goals'
import { momentum, openStepToday } from '../nudges'
import { snooze } from '../push'
import { useStore } from '../store'
import { plainText } from '../text'
import { toISODate } from '../week'

/** The screen a tapped notification opens: how the goal is going, and one tap to act on it. */
export function NudgeSheet() {
  const [params] = useState(() => new URLSearchParams(window.location.search))
  const goalId = params.get('nudge')
  const data = useStore((s) => s.data)
  const [open, setOpen] = useState(!!goalId)
  const [said, setSaid] = useState('')
  const now = new Date()
  const today = toISODate(now)
  const board = goalId ? goalBoard(data, goalId, today) : undefined
  const step = goalId ? openStepToday(data, goalId, now) : undefined

  const done = () => {
    if (step) useStore.getState().updateBlock({ kind: 'day', day: dayKeyOf(now) }, step.id, { done: true })
    setSaid('Done. Nice one.')
  }
  const later = async () => {
    try {
      await snooze(`⏰ ${board?.name ?? 'Your goal'}`, step ? `Next: ${plainText(step.text)}` : 'Ready now?', goalId ?? undefined)
      setSaid('See you in 30 minutes.')
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e))
    }
  }

  // The buttons on the notification itself arrive as ?do=.
  useEffect(() => {
    if (!goalId) return
    window.history.replaceState(window.history.state, '', window.location.pathname)
    if (params.get('do') === 'done') done()
    if (params.get('do') === 'snooze') void later()
  }, [])

  if (!open || !board || !goalId) return null
  const { streak } = momentum(data, goalId, today)
  const why = plainText(goalById(data, goalId)?.block.detail ?? '')

  return (
    <div className="nudge" role="dialog" aria-label={board.name}>
      <div className="nudge-body">
        <h2 className="nudge-title">{streak >= 2 ? `${streak} in a row.` : board.name}</h2>
        {streak >= 2 && <p>{board.name}</p>}
        <div className="nudge-stat">
          <strong>{Math.round(board.progress * 100)}%</strong>
          <span>of the way there</span>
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
            <button className="primary-btn" onClick={done}>
              Mark today’s step done
            </button>
            <button className="ghost-btn" onClick={() => void later()}>
              Remind me in 30 minutes
            </button>
          </>
        )}
        <button className="ghost-btn" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </div>
  )
}
