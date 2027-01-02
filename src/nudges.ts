import type { AppData, Block, PushKind } from './types'
import { findPhase, goalBoard, stepsByPhase } from './board'
import { checkinOn, clockOf, dayKeyOf } from './daily'
import { upcomingDue } from './due'
import { goalById } from './goals'
import { dueReminders } from './reminders'
import { rankedGoals } from './roadmap'
import { goalTimeOn } from './schedule'
import { plainText } from './text'
import { dayDate, parseISODate, toISODate } from './week'

/**
 * What to push to a person's devices right now. Pure: the server supplies the planner and the
 * device's local time, sends what is new, and remembers each `key` so nothing goes twice.
 */

export interface Nudge {
  key: string
  kind: PushKind
  title: string
  body: string
  /** The goal the tap-through NudgeSheet is about (goal nudges only). */
  goalId?: string
  /** Direct route to open when tapped (e.g. '/today' for deadline alerts). */
  url?: string
}

/** Nudges a day, timed items aside. */
export const DAILY_CAP = 3
/** No nudges at night. Timed items the user set themselves still arrive. */
const QUIET = { from: '22:00', to: '07:00' }
const MORNING = '08:00'
/** Escalating reminder checkpoints before a hard due date. */
export const DEADLINE_DAYS = new Set([14, 7, 3, 1, 0])

export const isQuiet = (now: Date) => clockOf(now) >= QUIET.from || clockOf(now) < QUIET.to

const WEEK_COLUMNS = ['mon', 'tue', 'wed', 'thu', 'fri', 'weekend'] as const

/** The days with a finished step for a goal; the weekend counts as its Saturday. */
function doneDays(data: AppData, goalId: string): Set<string> {
  const out = new Set<string>()
  for (const w of [data.week, ...data.archive]) {
    WEEK_COLUMNS.forEach((day, i) => {
      if ((w.days[day] ?? []).some((b) => b.done && b.goalId === goalId)) out.add(toISODate(dayDate(w.start, i)))
    })
  }
  return out
}

/** The day before, stepping over Sunday, which shares Saturday's column. */
function previous(date: Date): Date {
  const d = new Date(date)
  d.setDate(d.getDate() - 1)
  if (d.getDay() === 0) d.setDate(d.getDate() - 1)
  return d
}

export function momentum(data: AppData, goalId: string, today: string) {
  const done = doneDays(data, goalId)
  let day = parseISODate(today)
  if (day.getDay() === 0) day = previous(day)
  if (!done.has(toISODate(day))) day = previous(day)
  let streak = 0
  while (done.has(toISODate(day))) {
    streak++
    day = previous(day)
  }
  const last = [...done].filter((d) => d <= today).sort().at(-1)
  const quietDays = last ? Math.round((parseISODate(today).getTime() - parseISODate(last).getTime()) / 86_400_000) : 0
  return { streak, quietDays }
}

export function openStepToday(data: AppData, goalId: string, now: Date): Block | undefined {
  return (data.week.days[dayKeyOf(now)] ?? []).find((b) => b.type === 'todo' && !b.done && b.goalId === goalId)
}

/** A line that changes from one day to the next. */
const pick = (lines: [string, string][], now: Date) => lines[Math.floor(now.getTime() / 86_400_000) % lines.length]

function yesterdayOf(today: string): string {
  const d = parseISODate(today)
  d.setDate(d.getDate() - 1)
  return toISODate(d)
}

function goalLine(data: AppData, goalId: string, now: Date): [string, string] {
  const today = toISODate(now)
  const board = goalBoard(data, goalId, today)!
  const name = board.name
  const step = openStepToday(data, goalId, now)
  const next = step ? `Next: ${plainText(step.text)}` : 'Pick one small step.'
  const minOffer = step?.min ? `Minimum: ${plainText(step.min)}.` : 'No catching up. Just ten minutes.'
  const { streak, quietDays } = momentum(data, goalId, today)
  const phase = board.phases.find((p) => p.id === board.current)
  const left = phase ? phase.total - phase.done : 0
  const why = plainText(goalById(data, goalId)?.block.detail ?? '')
  const roughYesterday = checkinOn(data, yesterdayOf(today))?.mood === 'rough'

  if (roughYesterday) {
    return [`${name} — keep it light today`, why ? `Remember why: ${why} ${minOffer}` : minOffer]
  }
  if (phase?.reward && left > 0 && left <= 2) return [`${left} ${left === 1 ? 'step' : 'steps'} from your reward`, `${phase.reward.title} is close. ${next}`]
  if (streak >= 2) return [`${streak} in a row on ${name}`, `Today makes ${streak + 1}. ${next}`]
  if (quietDays >= 2) {
    return [`${name} — quiet for ${quietDays} days`, why ? `Remember why: ${why} ${minOffer}` : minOffer]
  }
  return pick(
    [
      [`Time for ${name}`, next],
      [`${name} is up`, next],
      [`A little ${name}?`, why ? `You said: ${why}` : next],
      [`Ten minutes for ${name}`, step?.min ? `Start small: ${plainText(step.min)}` : 'Starting is the hard part.'],
      [`${name}, your move`, next],
      [`Your ${name} slot`, next],
      [`Room for ${name}`, why ? `Remember why: ${why}` : next],
    ],
    now,
  )
}

/** Every phase whose steps are all done: each is celebrated once. */
export function wins(data: AppData): Nudge[] {
  return [...stepsByPhase(data)].flatMap(([id, steps]) => {
    const phase = steps.length && steps.every((s) => s.done) ? findPhase(data, id) : undefined
    if (!phase) return []
    const body = phase.reward ? `You earned: ${phase.reward}` : `Come and see how far ${phase.goal} has come.`
    return [{ key: `win:${id}`, kind: 'wins' as const, title: `Phase complete: ${phase.name}`, body }]
  })
}

/** Escalating alerts (14d, 7d, 3d, 1d, and day-of) for open items with a hard `due` date. */
export function deadlineAlerts(data: AppData, now: Date): Nudge[] {
  if (clockOf(now) < MORNING) return []
  const today = toISODate(now)
  const out: Nudge[] = []
  for (const item of upcomingDue(data, today, 14)) {
    if (!DEADLINE_DAYS.has(item.daysLeft)) continue
    const label = plainText(item.block.text).trim()
    if (!label) continue
    const goal = item.block.goalId ? goalById(data, item.block.goalId) : undefined
    const title =
      item.daysLeft === 0
        ? `Due today: ${label}`
        : `${item.daysLeft} ${item.daysLeft === 1 ? 'day' : 'days'} left: ${label}`
    const where = item.onWeek ? 'Already on this week.' : 'Not on this week yet — tap to open Today and place it.'
    const body = goal ? `${goal.name} · ${where}` : where
    // Route deadline alerts to /today (not /?nudge=<goalId>) so notification actions never tick an unrelated step on Today.
    out.push({ key: `deadline:${item.block.id}:${item.daysLeft}d`, kind: 'deadlines', title, body, url: '/today' })
  }
  return out
}

function addClockMinutes(hhmm: string, add: number): string {
  const [h, m] = hhmm.split(':').map(Number)
  const t = Math.min(h * 60 + m + add, 24 * 60)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

export function nudgesDue(data: AppData, now: Date): Nudge[] {
  const today = toISODate(now)
  const time = clockOf(now)
  const quiet = isQuiet(now)
  const running = rankedGoals(data).filter((g) => !g.block.paused)
  const out: Nudge[] = []

  for (const r of dueReminders({ ...data, settings: { ...data.settings, reminders: true } }, now)) {
    if (r.key.startsWith('item:')) out.push({ ...r, kind: 'items' })
    else if (r.key.startsWith('checkin:')) out.push({ ...r, kind: 'checkin', title: r.title })
  }

  const at = goalTimeOn(data.settings, dayKeyOf(now))
  // Multi-goal nudges within the hour after goal time (covers all running ranked goals, dated or undated).
  if (at && running.length && time >= at && time < addClockMinutes(at, 60) && today >= data.week.start) {
    for (const g of running.slice(0, 2)) {
      const worked = doneDays(data, g.id).has(today) && !openStepToday(data, g.id, now)
      if (worked) continue
      const step = openStepToday(data, g.id, now)
      const { quietDays } = momentum(data, g.id, today)
      // Secondary goals nudge only when they have a step today or have gone quiet (≥ 2d).
      if (g.id !== running[0].id && !step && quietDays < 2) continue
      const [title, body] = goalLine(data, g.id, now)
      const key = g.id === running[0].id ? `goal:${today}` : `goal:${today}:${g.id}`
      out.push({ key, kind: 'goals', title, body, goalId: g.id })
    }
  }

  const morning = time >= MORNING && time < '09:00'
  const lead = running[0]
  const step = lead && openStepToday(data, lead.id, now)
  if (morning && lead && step && at && at >= '10:00' && today >= data.week.start) {
    out.push({ key: `morning:${today}`, kind: 'goals', title: `${lead.name} today at ${at}`, body: `First up: ${plainText(step.text)}`, goalId: lead.id })
  }

  out.push(...deadlineAlerts(data, now))
  out.push(...wins(data))
  const off = data.settings.push ?? {}
  return out.filter((n) => off[n.kind] !== false && (n.kind === 'items' || !quiet))
}
