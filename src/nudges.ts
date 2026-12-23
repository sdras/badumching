import type { AppData, Block, PushKind } from './types'
import { activeGoal, findPhase, goalBoard, stepsByPhase } from './board'
import { clockOf, dayKeyOf } from './daily'
import { goalById } from './goals'
import { dueReminders } from './reminders'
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
  /** The goal the tap-through screen is about. */
  goalId?: string
}

/** Nudges a day, timed items aside. */
export const DAILY_CAP = 3
/** No nudges at night. Timed items the user set themselves still arrive. */
const QUIET = { from: '22:00', to: '07:00' }
const MORNING = '08:00'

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

function goalLine(data: AppData, goalId: string, now: Date): [string, string] {
  const today = toISODate(now)
  const board = goalBoard(data, goalId, today)!
  const name = board.name
  const step = openStepToday(data, goalId, now)
  const next = step ? `Next: ${plainText(step.text)}` : 'Pick one small step.'
  const { streak, quietDays } = momentum(data, goalId, today)
  const phase = board.phases.find((p) => p.id === board.current)
  const left = phase ? phase.total - phase.done : 0
  const why = plainText(goalById(data, goalId)?.block.detail ?? '')
  if (phase?.reward && left > 0 && left <= 2) return [`🎁 ${left} ${left === 1 ? 'step' : 'steps'} from your reward`, `${phase.reward.title} is close. ${next}`]
  if (streak >= 2) return [`🔥 ${streak} in a row`, `Today makes ${streak + 1}. ${next}`]
  if (quietDays >= 3) return [`🌱 ${name}, quiet for ${quietDays} days`, 'No catching up. Just ten minutes.']
  return pick(
    [
      [`Time for ${name}`, next],
      [`🎯 ${name} is up`, next],
      [`✨ A little ${name}?`, why ? `You said: ${why}` : next],
      [`⏳ Ten minutes for ${name}`, 'Starting is the hard part.'],
      [`🚀 ${name}, your move`, next],
      [`📍 Your ${name} slot`, next],
      [`🌤 Room for ${name}`, why ? `Remember why: ${why}` : next],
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
    return [{ key: `win:${id}`, kind: 'wins' as const, title: `🏆 Phase complete: ${phase.name}`, body }]
  })
}

export function nudgesDue(data: AppData, now: Date): Nudge[] {
  const today = toISODate(now)
  const quiet = isQuiet(now)
  const goal = activeGoal(data, today)
  const out: Nudge[] = []

  for (const r of dueReminders({ ...data, settings: { ...data.settings, reminders: true } }, now)) {
    if (r.key.startsWith('item:')) out.push({ ...r, kind: 'items' })
    else if (r.key.startsWith('checkin:')) out.push({ ...r, kind: 'checkin', title: `🌙 ${r.title}` })
    else if (goal) {
      // Today's work on the goal is already ticked: nothing to nudge about.
      const worked = doneDays(data, goal.id).has(today) && !openStepToday(data, goal.id, now)
      if (worked) continue
      const [title, body] = goalLine(data, goal.id, now)
      out.push({ key: r.key, kind: 'goals', title, body, goalId: goal.id })
    }
  }

  const at = goalTimeOn(data.settings, dayKeyOf(now))
  const step = goal && openStepToday(data, goal.id, now)
  const morning = clockOf(now) >= MORNING && clockOf(now) < '09:00'
  if (morning && goal && step && at && at >= '10:00' && today >= data.week.start) {
    out.push({ key: `morning:${today}`, kind: 'goals', title: `🌅 ${goal.name} today at ${at}`, body: `First up: ${plainText(step.text)}`, goalId: goal.id })
  }

  out.push(...wins(data))
  const off = data.settings.push ?? {}
  return out.filter((n) => off[n.kind] !== false && (n.kind === 'items' || !quiet))
}
