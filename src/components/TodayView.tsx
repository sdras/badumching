import { useEffect, useState, type CSSProperties } from 'react'
import { useStore, type Loc } from '../store'
import { goalById, goalHue } from '../goals'
import { goalHorizon, rankedGoals } from '../roadmap'
import { plainText } from '../text'
import { activeGoal, goalBoard, weekSteps, type Board } from '../board'
import { checkinDue, checkinOn, checkinStreak, clockOf, leftFromYesterday, dayKeyOf, dayShare, daysAgo, missedCheckin } from '../daily'
import { journalLine } from '../journal'
import { DEFAULT_DAY_HOURS, formatMinutes, nextDayWithRoom } from '../capacity'
import { dayDate, parseISODate, toISODate } from '../week'
import type { AppData, Block, DayKey, Mood } from '../types'
import { TodoSection } from './TodoSection'
import { dueTime, formatDue, upcomingDue, waitingItems } from '../due'

const DAY_NAME: Record<Exclude<DayKey, 'notes'>, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', weekend: 'the weekend' }
const DAY_SHORT: Record<Exclude<DayKey, 'notes'>, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', weekend: 'Weekend' }
const MOODS: [Mood, string][] = [
  ['great', 'Great'],
  ['ok', 'OK'],
  ['rough', 'Rough'],
]

/** Locate a step block in Notes or any page so we move the real block instead of duplicating it. */
function findUnplacedStep(data: AppData, id: string): { loc: Loc; parentId?: string } | undefined {
  const scan = (blocks: Block[] | undefined, loc: Loc, parentId?: string): { loc: Loc; parentId?: string } | undefined => {
    for (const b of blocks ?? []) {
      if (b.id === id) return { loc, parentId }
      const hit = scan(b.children, loc, b.id)
      if (hit) return hit
    }
    return undefined
  }
  const inNotes = scan(data.week.days.notes, { kind: 'day', day: 'notes' })
  if (inNotes) return inNotes
  for (const l of data.lists) {
    const hit = scan(l.items, { kind: 'list', listId: l.id })
    if (hit) return hit
  }
  return undefined
}

/** Today on one screen: direction compass (why), optional refocus adaptation, today's list, waiting blockers, 30-day deadline radar, and check-in. */
export function TodayView() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])
  const data = useStore((s) => s.data)
  const refocusRequested = useStore((s) => s.refocusToday)
  const clearTodayRefocus = useStore((s) => s.clearTodayRefocus)
  const day = dayKeyOf(now)
  const live = toISODate(now) >= data.week.start
  const hours = day === 'weekend' ? (data.settings.weekendHours ?? data.settings.dayHours ?? DEFAULT_DAY_HOURS) : (data.settings.dayHours ?? DEFAULT_DAY_HOURS)
  const todayIso = toISODate(now)
  const missed = missedCheckin(data, todayIso)
  const todayCheckin = checkinOn(data, todayIso)
  const [refocus, setRefocus] = useState(() => todayCheckin?.mood === 'rough' || refocusRequested)

  // StrictMode-safe consumption of the one-shot refocus request from GoalBoardView.
  useEffect(() => {
    if (!refocusRequested) return
    setRefocus(true)
    clearTodayRefocus()
  }, [refocusRequested, clearTodayRefocus])

  // Top ranked running goal leads the direction compass so your "why" is always above the work.
  const ranked = rankedGoals(data).filter((g) => !g.block.paused)
  const leadGoal = ranked[0]
  const leadBoard = leadGoal ? goalBoard(data, leadGoal.id, todayIso) : undefined

  // Other goals with steps today, with why they matter and what they earn.
  const rank = ranked.map((g) => g.id)
  const byRank = (a: string, b: string) => (rank.indexOf(a) + 1 || Infinity) - (rank.indexOf(b) + 1 || Infinity)
  const whys = [...new Set((data.week.days[day] ?? []).flatMap((it) => (it.goalId ? [it.goalId] : [])))]
    .filter((id) => id !== leadGoal?.id)
    .sort(byRank)
    .flatMap((id) => {
      const g = goalById(data, id)
      if (!g) return []
      const reward = g.block.children?.find((c) => c.type === 'reward' && !c.phaseId)
      const why = g.block.detail?.trim()
      return why || reward ? [{ id, name: g.name, why, reward: reward ? plainText(reward.text) : undefined }] : []
    })

  return (
    <div className="today-view">
      <header className="today-head">
        <div>
          <h1>Today</h1>
          <span className="today-date">{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        </div>
        {live && (
          <div className="today-energy" role="group" aria-label="Energy mode">
            <button type="button" className={!refocus ? 'active' : undefined} aria-pressed={!refocus} onClick={() => setRefocus(false)}>
              Steady
            </button>
            <button type="button" className={'rough' + (refocus ? ' active' : '')} aria-pressed={refocus} onClick={() => setRefocus(true)}>
              Low energy
            </button>
          </div>
        )}
      </header>

      {leadGoal && leadBoard && <DirectionCompass goalId={leadGoal.id} board={leadBoard} why={leadGoal.block.detail?.trim()} hue={goalHue(leadGoal.block)} />}
      {live && refocus && <RefocusPanel day={day} todayIso={todayIso} onExit={() => setRefocus(false)} />}
      {live && <CarryOver now={now} day={day} />}
      {live ? (
        <TodoSection
          title={DAY_NAME[day]}
          blocks={data.week.days[day]}
          loc={{ kind: 'day', day }}
          capacity={hours * 60}
          className="today-list"
          hint="A quiet day. Add one small step toward a goal, or take the rest."
        />
      ) : (
        <p className="today-empty">Next week is up already. Plan it on This Week.</p>
      )}
      {live && <WaitingStrip todayIso={todayIso} />}
      {live && <UpcomingDeadlines day={day} todayIso={todayIso} />}
      {live && whys.length > 0 && (
        <ul className="today-whys" aria-label="Why today's other steps matter">
          {whys.map((w) => (
            <li key={w.id}>
              <button onClick={() => useStore.getState().setView({ name: 'goal', goalId: w.id })}>
                <b>{w.name}</b>
                {w.why && <span className="today-why">{w.why}</span>}
                {w.reward && <span className="today-for">For {w.reward}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {missed && (
        <Checkin
          date={missed}
          day={dayKeyOf(parseISODate(missed))}
          label={daysAgo(todayIso, missed) === 1 ? 'How did yesterday go?' : `How did ${DAY_NAME[dayKeyOf(parseISODate(missed))]} go?`}
          onRough={() => setRefocus(true)}
        />
      )}
      {checkinDue(data.settings, day, clockOf(now)) && <Checkin date={todayIso} day={day} label="How did today go?" onRough={() => setRefocus(true)} />}
    </div>
  )
}

/** Top-ranked goal's direction card: puts "why" and reward above the day's work so refocusing takes a glance. */
function DirectionCompass({ goalId, board, why, hue }: { goalId: string; board: Board; why?: string; hue: string }) {
  const setView = useStore((s) => s.setView)
  const reward = board.rewards[0]?.title
  const current = board.phases.find((p) => p.id === board.current)
  const horizon = goalHorizon(board.daysLeft)
  const past = board.daysLeft !== undefined && board.daysLeft < 0
  return (
    <button
      type="button"
      className="today-compass"
      style={{ '--goal': hue } as CSSProperties}
      onClick={() => setView({ name: 'goal', goalId })}
    >
      <span className="tc-body">
        <span className="tc-top">
          <span className="tc-pill">{horizon === 'short' ? 'Short-term' : 'Long-term'}</span>
          <b className="tc-name">{board.name}</b>
        </span>
        {why && <span className="tc-why">“{why}”</span>}
        {(reward || current) && (
          <span className="tc-meta">
            {reward && (
              <span>
                Reward: <b>{reward}</b>
              </span>
            )}
            {current && (
              <span>
                Stage: <b>{current.name}</b> ({current.done}/{current.total})
              </span>
            )}
          </span>
        )}
      </span>
      {board.daysLeft !== undefined && (
        <span className="tc-days">
          <span className="tc-num">{past ? Math.abs(board.daysLeft) : board.daysLeft}</span>
          <span>{past ? 'days past' : board.daysLeft === 1 ? 'day left' : 'days left'}</span>
        </span>
      )}
    </button>
  )
}

/** Interactive rough-day adaptation (AC-45): shrink to minimum versions, slide steps to the next day with room, or pull one small step. */
function RefocusPanel({ day, todayIso, onExit }: { day: Exclude<DayKey, 'notes'>; todayIso: string; onExit: () => void }) {
  const data = useStore((s) => s.data)
  const { updateBlock, moveBlock, moveMany } = useStore.getState()
  const [status, setStatus] = useState('')
  const openToday = (data.week.days[day] ?? []).filter((b) => b.type === 'todo' && !b.done && !b.eventId)
  const openGoalSteps = openToday.filter((b) => !!b.goalId)
  const heaviest = [...openToday].sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0))[0]
  const roomDay = heaviest ? nextDayWithRoom(data.week, data.settings, day, heaviest.minutes ?? 30) : nextDayWithRoom(data.week, data.settings, day, 30)

  const lead = rankedGoals(data).filter((g) => !g.block.paused)[0]
  const weekEnd = toISODate(dayDate(data.week.start, 6))
  const proposed = lead ? weekSteps(data, lead.id, todayIso, weekEnd)[0] : undefined

  const doMinimum = (b: Block) => {
    updateBlock({ kind: 'day', day }, b.id, { done: true, minDone: true })
    setStatus(`Ticked smallest version of “${plainText(b.text)}”. Streak protected.`)
  }
  const slideToRoom = (b: Block) => {
    const target = nextDayWithRoom(data.week, data.settings, day, b.minutes ?? 30)
    if (!target || target === 'notes') {
      setStatus('No open room left later this week — try a smallest version instead.')
      return
    }
    moveBlock({ kind: 'day', day }, b.id, { kind: 'day', day: target })
    setStatus(`Moved “${plainText(b.text)}” to ${DAY_NAME[target]}.`)
  }
  const pullOneSmall = () => {
    if (!proposed) return
    const origin = findUnplacedStep(data, proposed.id)
    if (!origin) return
    moveMany([{ id: proposed.id, loc: origin.loc, parentId: origin.parentId }], { kind: 'day', day })
    setStatus(`Placed “${plainText(proposed.text)}” on today.`)
  }

  return (
    <section className="today-refocus" aria-label="Refocus and adapt today">
      <div className="tr-head">
        <strong>Protect the streak — shrink today, keep the plan</strong>
        <button type="button" className="link-btn" onClick={onExit}>
          Back to steady
        </button>
      </div>
      <p className="tr-copy">
        Low energy is normal. Tick a step’s smallest version, or slide a heavy item to a calmer day with room — no rollover guilt.
      </p>

      {openToday.length > 0 ? (
        <ul className="tr-list">
          {(openGoalSteps.length ? openGoalSteps : openToday).slice(0, 4).map((b) => {
            const target = nextDayWithRoom(data.week, data.settings, day, b.minutes ?? 30)
            return (
              <li key={b.id}>
                <span className="tr-item">
                  <b>{plainText(b.text)}</b>
                  {b.min && <small>Smallest version: {plainText(b.min)}</small>}
                </span>
                <span className="tr-btns">
                  <button type="button" className="ghost-btn tr-min-btn" onClick={() => doMinimum(b)}>
                    {b.min ? 'Tick minimum' : 'Count 10m min'}
                  </button>
                  {target && target !== 'notes' && (
                    <button type="button" className="ghost-btn" onClick={() => slideToRoom(b)}>
                      Move → {DAY_SHORT[target]}
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="tr-empty">
          {proposed && lead ? (
            <button type="button" className="primary-btn small" onClick={pullOneSmall}>
              Pull 1 step from {lead.name}: “{plainText(proposed.text)}”
            </button>
          ) : (
            <span>Today is already light. Rest, or open a goal board to pick one small step.</span>
          )}
        </div>
      )}

      {heaviest && roomDay && roomDay !== 'notes' && openToday.length > 1 && (
        <div className="tr-foot">
          <button type="button" className="ghost-btn" onClick={() => slideToRoom(heaviest)}>
            Slide heaviest ({heaviest.minutes ? formatMinutes(heaviest.minutes) : 'item'}) → {DAY_SHORT[roomDay]}
          </button>
        </div>
      )}
      <p className="tr-status" role="status">
        {status}
      </p>
    </section>
  )
}

function Checkin({ date, day, label, onRough }: { date: string; day: Exclude<DayKey, 'notes'>; label: string; onRough: () => void }) {
  const data = useStore((s) => s.data)
  const setCheckin = useStore((s) => s.setCheckin)
  const [note, setNote] = useState('')
  const [noJournal, setNoJournal] = useState(false)
  const done = checkinOn(data, date)
  const goal = activeGoal(data, toISODate(new Date()))
  if (done?.skipped) return null
  if (done?.mood) {
    const share = goal && date >= data.week.start ? dayShare(data, goal.id, day) : 0
    const streak = checkinStreak(data, toISODate(new Date()))
    return (
      <section className="checkin done" aria-live="polite">
        <span>Checked in: {done.mood}.</span>
        {goal && share > 0 && <span> That moved {goal.name} {share}% along.</span>}
        {done.mood === 'rough' && (
          <button type="button" className="link-btn" onClick={onRough}>
            Adapt today’s plan
          </button>
        )}
        {streak > 1 && <span className="checkin-streak"> {streak} days in a row.</span>}
      </section>
    )
  }
  return (
    <section className="checkin" aria-label={label}>
      <h2>{label}</h2>
      <div className="checkin-moods" role="group" aria-label="Mood">
        {MOODS.map(([m, text]) => (
          <button
            key={m}
            className={'checkin-mood ' + m}
            onClick={() => {
              if (note.trim() && !journalLine(note.trim(), goal?.id)) return setNoJournal(true)
              setCheckin(date, { mood: m })
              if (m === 'rough') onRough()
            }}
          >
            {text}
          </button>
        ))}
      </div>
      <textarea className="checkin-note" rows={2} placeholder="A line for the journal (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="A line for the journal" />
      {noJournal && <p className="settings-note">There's no journal page to keep that line. Make one from New page, or clear the line to check in without it.</p>}
      <button className="checkin-skip" onClick={() => setCheckin(date, { skipped: true })}>
        Not today
      </button>
    </section>
  )
}

/** Yesterday's open to-dos, offered once on Today with one tap to bring them over. */
function CarryOver({ now, day }: { now: Date; day: Exclude<DayKey, 'notes'> }) {
  const data = useStore((s) => s.data)
  const moveMany = useStore((s) => s.moveMany)
  const left = leftFromYesterday(data, now)
  if (!left) return null
  const n = left.ids.length
  return (
    <div className="carry-over" role="status">
      <span>
        {n} open from {DAY_NAME[left.day]}
      </span>
      <button className="primary-btn" onClick={() => moveMany(left.ids.map((id) => ({ id, loc: { kind: 'day', day: left.day } })), { kind: 'day', day })}>
        Bring {n === 1 ? 'it' : 'them'} to today
      </button>
    </div>
  )
}

/** Open blockers waiting on someone else: kept calm and out of rollover nag counts. */
function WaitingStrip({ todayIso }: { todayIso: string }) {
  const data = useStore((s) => s.data)
  const { updateBlock } = useStore.getState()
  const items = waitingItems(data, todayIso)
  if (!items.length) return null
  return (
    <section className="today-waiting" aria-labelledby="today-waiting-h">
      <h2 id="today-waiting-h">Waiting on</h2>
      <ul>
        {items.map(({ block, loc, parentId, daysToFollowUp }) => {
          const goal = block.goalId ? goalById(data, block.goalId) : undefined
          const dueFollow = daysToFollowUp !== undefined && daysToFollowUp <= 0
          return (
            <li key={block.id} className={dueFollow ? 'followup-due' : undefined}>
              <span className="tw-text">
                <b>{plainText(block.text)}</b>
                <small>
                  Waiting on {block.waitingOn}
                  {block.followUp ? ` · follow up ${formatDue(block.followUp)}` : ''}
                </small>
              </span>
              {goal && <span className="today-due-goal">{goal.name}</span>}
              <button
                type="button"
                className="link-btn"
                onClick={() => updateBlock(loc, block.id, { waitingOn: undefined, followUp: undefined }, parentId)}
              >
                Unblock
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** Open items with a `due` date from overdue through the next 30 days across all goals and pages. */
function UpcomingDeadlines({ day, todayIso }: { day: Exclude<DayKey, 'notes'>; todayIso: string }) {
  const data = useStore((s) => s.data)
  const { moveMany, updateBlock } = useStore.getState()
  const rank = rankedGoals(data).map((g) => g.id)
  const at = (id?: string) => (id && rank.includes(id) ? rank.indexOf(id) : rank.length)
  const items = upcomingDue(data, todayIso, 30)
    .filter((it) => !it.onWeek)
    .sort((a, b) => a.daysLeft - b.daysLeft || at(a.block.goalId) - at(b.block.goalId))
  if (!items.length) return null

  const badge = (daysLeft: number) => {
    if (daysLeft < 0) return `${Math.abs(daysLeft)}d overdue`
    if (daysLeft === 0) return 'Today'
    return `In ${daysLeft}d`
  }

  return (
    <section className="today-due today-radar" aria-labelledby="today-due-h">
      <div className="today-radar-head">
        <h2 id="today-due-h">Upcoming deadlines · next 30 days</h2>
      </div>
      <ul>
        {items.slice(0, 8).map(({ block, loc, parentId, daysLeft }) => {
          const goal = block.goalId ? goalById(data, block.goalId) : undefined
          const targetDay = daysLeft <= 0 ? day : (nextDayWithRoom(data.week, data.settings, day, block.minutes ?? 30) ?? day)
          return (
            <li key={block.id}>
              <button
                type="button"
                className="today-due-check"
                aria-label={`Mark ${plainText(block.text)} done`}
                onClick={() => updateBlock(loc, block.id, { done: true }, parentId)}
              />
              <span className={'due-chip' + (daysLeft <= 3 ? ' late' : '')}>{badge(daysLeft)}</span>
              <span className="today-due-text">{plainText(block.text)}</span>
              {dueTime(block.due!) && <span className="due-chip">{dueTime(block.due!)}</span>}
              {goal && <span className="today-due-goal">{goal.name}</span>}
              <button
                type="button"
                className="link-btn"
                onClick={() => moveMany([{ id: block.id, loc, parentId }], { kind: 'day', day: targetDay === 'notes' ? day : targetDay })}
              >
                {daysLeft <= 0 ? 'Do today' : `Place on ${DAY_SHORT[targetDay === 'notes' ? day : targetDay]}`}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
