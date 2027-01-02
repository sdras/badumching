import type { AppData, Block } from './types'
import { DAY_KEYS } from './types'
import { goals, type Goal } from './goals'
import { goalBoard, stepsByPhase } from './board'
import { dayDate, parseISODate, toISODate } from './week'

/**
 * Every goal on one timeline: each goal's dated stages across 12 weeks, 6 months, or 12 months,
 * the hours its open steps ask of each week against the weekly goal time, and the first stretch
 * that asks too much.
 */

export const WEEKS = 12
/** Weeks shown before this one (in 12w mode). */
export const PAST_WEEKS = 3
export const DEFAULT_GOAL_WEEK_HOURS = 7
/** Minutes a step with no estimate counts for. */
export const UNESTIMATED_MINUTES = 30

export type RoadmapZoom = '12w' | '6m' | '12m'

const ZOOM_CONFIG: Record<RoadmapZoom, { weeks: number; past: number }> = {
  '12w': { weeks: WEEKS, past: PAST_WEEKS },
  '6m': { weeks: 26, past: 2 },
  '12m': { weeks: 52, past: 2 },
}

const DAY = 86_400_000
const WEEK_COLS = ['mon', 'tue', 'wed', 'thu', 'fri', 'weekend'] as const

export const addDays = (iso: string, n: number): string => {
  const d = parseISODate(iso)
  return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n))
}
const daysFrom = (from: string, to: string) => Math.round((parseISODate(to).getTime() - parseISODate(from).getTime()) / DAY)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "Feb 1". */
export const shortDate = (iso: string) => {
  const d = parseISODate(iso)
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`
}
const stepMinutes = (b: Block) => (b.minutes && b.minutes > 0 ? b.minutes : UNESTIMATED_MINUTES)

/** Goals that are not reached, most important first: the stored rank, then the rest in page order. */
export function rankedGoals(data: AppData): Goal[] {
  const all = goals(data).filter((g) => !g.block.achieved)
  const rank = data.settings.goalRank ?? []
  const at = (g: Goal) => (rank.includes(g.id) ? rank.indexOf(g.id) : rank.length + all.indexOf(g))
  // Paused goals sink below running ones.
  return [...all].sort((a, b) => Number(!!a.block.paused) - Number(!!b.block.paused) || at(a) - at(b))
}

/** Goal ids in rank order with `id` moved to `to`, for setGoalRank. */
export function moveRank(data: AppData, id: string, to: number): string[] {
  const ids = rankedGoals(data).map((g) => g.id).filter((x) => x !== id)
  ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id)
  return ids
}

export interface RoadStage {
  id: string
  name: string
  /** Fractions of the twelve weeks, 0–1. */
  left: number
  width: number
  /** Steps done, 0–1. */
  done: number
}

/** Short-term sprint (target within 45 days, including past-target) vs longer-term horizon. */
export function goalHorizon(daysLeft?: number): 'short' | 'long' {
  return daysLeft !== undefined && daysLeft <= 45 ? 'short' : 'long'
}

/** Days since a goal last had a completed step (0 when active today or never started yet). */
function quietDaysFor(data: AppData, goalId: string, today: string): number {
  let latest = ''
  for (const w of [data.week, ...data.archive]) {
    WEEK_COLS.forEach((day, i) => {
      if ((w.days[day] ?? []).some((b) => b.done && b.goalId === goalId)) {
        const iso = toISODate(dayDate(w.start, i))
        if (iso <= today && iso > latest) latest = iso
      }
    })
  }
  return latest ? Math.max(0, daysFrom(latest, today)) : 0
}

export interface RoadRow {
  goal: Goal
  /** 1-based among running goals; undefined when paused. */
  rank?: number
  paused: boolean
  meta: string
  horizon: 'short' | 'long'
  quietDays: number
  stages: RoadStage[]
  /** Where the target sits, 0–1, when it is inside the window. */
  target?: number
  /** Minutes its open steps ask of this week. */
  thisWeek: number
  /** The stage under way and how far along, for the phone card. */
  now: string
  /** The stage under way, by id. */
  current?: string
}

export interface WeekLoad {
  start: string
  minutes: number
  past: boolean
  over: boolean
}

/** A stage's share of one clash. */
interface Part {
  goal: Goal
  rank: number
  phaseId: string
  stage: string
  start?: string
  minutes: number
}

export interface Clash {
  start: string
  /** The Sunday that ends the stretch. */
  end: string
  weeks: number
  /** The busiest week's minutes. */
  peak: number
  budget: number
  says: string
  /** The lowest-ranked stage in the stretch, to push past it. */
  push?: { goal: Goal; phaseId: string; stage: string; weeks: number }
  /** The lowest-ranked goal in the stretch, when more than one goal is in it. */
  pause?: Goal
  /** Weekly hours that would cover the busiest week. */
  hours: number
}

export interface Roadmap {
  /** Active zoom level. */
  zoom: RoadmapZoom
  /** Number of weeks covered by the window. */
  weekCount: number
  /** The Monday of the first week shown. */
  from: string
  weeks: { start: string; label: string; current: boolean }[]
  /** Where today sits, 0–1. */
  today: number
  rows: RoadRow[]
  load: WeekLoad[]
  /** Weekly goal time in minutes. */
  budget: number
  clash?: Clash
}

export function roadmap(data: AppData, today: string, zoom: RoadmapZoom = '12w'): Roadmap {
  const { weeks: weekCount, past } = ZOOM_CONFIG[zoom]
  const span = weekCount * 7
  const monday = data.week.start
  const from = addDays(monday, -7 * past)
  const frac = (iso: string) => Math.min(1, Math.max(0, daysFrom(from, iso) / span))
  const weekOf = (iso: string) => Math.floor(daysFrom(from, iso) / 7)
  const budget = Math.round((data.settings.goalWeekHours ?? DEFAULT_GOAL_WEEK_HOURS) * 60)

  let lastMonth = -1
  const weeks = Array.from({ length: weekCount }, (_, i) => {
    const start = addDays(from, i * 7)
    const d = parseISODate(start)
    let label = ''
    if (zoom === '12w') {
      label = i === 0 || d.getDate() <= 7 ? shortDate(start) : String(d.getDate())
    } else if (d.getMonth() !== lastMonth) {
      label = zoom === '12m' && d.getMonth() === 0 && i > 0 ? `${MONTHS[0]} '${String(d.getFullYear()).slice(2)}` : MONTHS[d.getMonth()]
      lastMonth = d.getMonth()
    }
    return { start, label, current: i === past }
  })

  const steps = stepsByPhase(data)
  const minutes = Array.from({ length: weekCount }, () => 0)
  const parts: Map<string, Part>[] = Array.from({ length: weekCount }, () => new Map())

  // Past weeks: what was done toward any goal.
  for (const w of data.archive) {
    const i = weekOf(w.start)
    if (i < 0 || i >= past) continue
    const walk = (bs: Block[] | undefined) => {
      for (const b of bs ?? []) {
        if (b.type === 'todo' && b.done && (b.phaseId || b.goalId)) minutes[i] += stepMinutes(b)
        walk(b.children)
      }
    }
    for (const d of DAY_KEYS) walk(w.days[d])
  }

  let running = 0
  const rows: RoadRow[] = rankedGoals(data).map((goal) => {
    const paused = !!goal.block.paused
    const rank = paused ? undefined : ++running
    const board = goalBoard(data, goal.id, today)
    const stages: RoadStage[] = []
    let thisWeek = 0
    for (const p of board?.phases ?? []) {
      const s = p.start ?? p.end
      const e = p.end ?? p.start
      if (!s || !e) continue
      if (!p.parent) {
        const left = frac(s)
        const right = Math.min(1, Math.max(0, (daysFrom(from, e) + 1) / span))
        if (right > left) stages.push({ id: p.id, name: p.name, left, width: right - left, done: p.total ? p.done / p.total : p.complete ? 1 : 0 })
      }
      // Load: a leaf's open steps, spread evenly from this week (or its start) to its end.
      if (paused || p.subs.length || p.complete) continue
      const open = (steps.get(p.id) ?? []).filter((b) => !b.done).reduce((n, b) => n + stepMinutes(b), 0)
      if (!open) continue
      const a = Math.max(past, weekOf(s))
      const z = Math.max(past, weekOf(e))
      const each = open / (z - a + 1)
      if (a === past) thisWeek += each
      for (let i = a; i <= Math.min(z, weekCount - 1); i++) {
        minutes[i] += each
        const prior = parts[i].get(p.id)
        parts[i].set(p.id, { goal, rank: rank ?? Infinity, phaseId: p.id, stage: p.name, start: p.start, minutes: (prior?.minutes ?? 0) + each })
      }
    }
    const pct = Math.round((board?.progress ?? 0) * 100)
    const target = goal.block.target
    const meta = paused ? 'Paused' : !stages.length ? 'No dated stages' : target ? `${pct}% · ${shortDate(target)}` : `${pct}%`
    const inside = target && daysFrom(from, target) >= 0 && daysFrom(from, target) <= span
    const cur = board?.phases.find((p) => p.id === board.current)
    const top = cur?.parent ?? cur?.id
    const now = paused ? 'Paused' : cur ? `${cur.name} · ${cur.total ? Math.round((cur.done / cur.total) * 100) : 0}% done` : 'No stages yet'
    return {
      goal,
      rank,
      paused,
      meta,
      horizon: goalHorizon(board?.daysLeft),
      quietDays: paused ? 0 : quietDaysFor(data, goal.id, today),
      stages,
      target: inside ? frac(target) : undefined,
      thisWeek: Math.round(thisWeek),
      now,
      current: top,
    }
  })

  const load = minutes.map((m, i) => ({ start: weeks[i].start, minutes: Math.round(m), past: i < past, over: i >= past && Math.round(m) > budget }))
  return { zoom, weekCount, from, weeks, today: Math.min(1, Math.max(0, (daysFrom(from, today) + 0.5) / span)), rows, load, budget, clash: findClash(load, parts, budget) }
}

const hoursText = (m: number) => `${Math.round((m / 60) * 2) / 2}h`

function findClash(load: WeekLoad[], parts: Map<string, Part>[], budget: number): Clash | undefined {
  const a = load.findIndex((w) => w.over)
  if (a < 0) return undefined
  let z = a
  while (z + 1 < load.length && load[z + 1].over) z++
  const run = z - a + 1
  const peak = Math.max(...load.slice(a, z + 1).map((w) => w.minutes))
  const byStage = new Map<string, Part>()
  for (let i = a; i <= z; i++) {
    for (const p of parts[i].values()) {
      const had = byStage.get(p.phaseId)
      byStage.set(p.phaseId, { ...p, minutes: (had?.minutes ?? 0) + p.minutes })
    }
  }
  const all = [...byStage.values()]
  const top = [...all].sort((x, y) => y.minutes - x.minutes).slice(0, 2)
  const name = (p: Part) => `${p.goal.name} “${p.stage}”`
  const span = run === 1 ? 'week' : `${run === 2 ? 'two' : run === 3 ? 'three' : run} weeks`
  const says =
    top.length > 1
      ? `${name(top[0])} and ${name(top[1])} land on the same ${span}.`
      : top.length
        ? `${name(top[0])} needs more than your goal time.`
        : 'More is planned than your goal time holds.'
  // Fixes act on the stages the message names, lowest-ranked first.
  const last = [...top].sort((x, y) => y.rank - x.rank || (y.start ?? '').localeCompare(x.start ?? ''))[0]
  const goalsIn = [...new Map(top.map((p) => [p.goal.id, p])).values()].sort((x, y) => y.rank - x.rank)
  return {
    start: load[a].start,
    end: addDays(load[z].start, 6),
    weeks: run,
    peak,
    budget,
    says,
    push: last?.start ? { goal: last.goal, phaseId: last.phaseId, stage: last.stage, weeks: run } : undefined,
    pause: goalsIn.length > 1 ? goalsIn[0].goal : undefined,
    hours: Math.ceil(peak / 60),
  }
}

/** The clash's headline: "Feb 1 – 21 asks for 11h a week. You have 7h." */
export function clashTitle(c: Clash): string {
  const s = parseISODate(c.start)
  const e = parseISODate(c.end)
  const end = s.getMonth() === e.getMonth() ? String(e.getDate()) : shortDate(c.end)
  return `${shortDate(c.start)} – ${end} asks for ${hoursText(c.peak)} a week. You have ${hoursText(c.budget)}.`
}

/** Dates for a stage and every later dated stage of its goal, moved `weeks` on. */
export function pushedStages(goal: Goal, phaseId: string, weeks: number): { id: string; phaseStart?: string; phaseEnd?: string }[] {
  const phases = (goal.block.children ?? []).filter((b) => b.type === 'phase')
  const from = phases.find((p) => p.id === phaseId)?.phaseStart
  if (!from) return []
  return phases
    .filter((p) => (p.phaseStart ?? p.phaseEnd ?? '') >= from)
    .map((p) => ({
      id: p.id,
      ...(p.phaseStart ? { phaseStart: addDays(p.phaseStart, weeks * 7) } : {}),
      ...(p.phaseEnd ? { phaseEnd: addDays(p.phaseEnd, weeks * 7) } : {}),
    }))
}

/** "Jan – Mar 2027", or "Nov 2026 – Feb 2027" across a new year: the months the roadmap shows. */
export function windowLabel(r: Roadmap): string {
  const a = parseISODate(r.from)
  const b = parseISODate(addDays(r.from, r.weekCount * 7 - 1))
  const m = (d: Date) => MONTHS[d.getMonth()]
  return a.getFullYear() === b.getFullYear() ? `${m(a)} – ${m(b)} ${b.getFullYear()}` : `${m(a)} ${a.getFullYear()} – ${m(b)} ${b.getFullYear()}`
}
