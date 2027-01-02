import type { AppData, Block, DayKey } from './types'
import { DAY_KEYS } from './types'
import { parseISODate, toISODate } from './week'

/**
 * A to-do's fixed date, with a time when it has one: "2027-01-12" or "2027-01-12T09:30", local.
 * The forms sort and compare as plain strings.
 */

const DUE = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}):(\d{2}))?$/
const DAY_MS = 86_400_000

/** Read a date with an optional time; undefined when it is not one. "9:05" becomes "09:05". */
export function parseDue(raw: string): string | undefined {
  const m = DUE.exec(raw.trim())
  if (!m) return undefined
  const [, day, h, min] = m
  const d = new Date(`${day}T12:00:00`)
  if (Number.isNaN(d.getTime()) || toISODate(d) !== day) return undefined
  if (h === undefined) return day
  if (Number(h) > 23 || Number(min) > 59) return undefined
  return `${day}T${h.padStart(2, '0')}:${min}`
}

export const dueDay = (due: string) => due.slice(0, 10)
export const dueTime = (due: string) => (due.length > 10 ? due.slice(11, 16) : '')

/** Whole calendar days from `today` (ISO) to `due`'s day (negative when overdue). */
export function daysUntilDue(due: string, today: string): number {
  return Math.round((parseISODate(dueDay(due)).getTime() - parseISODate(today).getTime()) / DAY_MS)
}

/** Passed: a dated one once its day is over, a timed one once its time is. */
export function isOverdue(due: string, now = new Date()): boolean {
  const today = toISODate(now)
  if (!dueTime(due)) return due < today
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return due < `${today}T${clock}`
}

/** "12 Jan" or "12 Jan, 09:30". */
export function formatDue(due: string): string {
  const day = new Date(`${dueDay(due)}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  const t = dueTime(due)
  return t ? `${day}, ${t}` : day
}

/** The same with a day and time changed; an empty day clears it, an empty time keeps the day only. */
export function withDue(day: string, time: string): string | undefined {
  if (!day) return undefined
  return time ? `${day}T${time}` : day
}

interface Placed {
  block: Block
  listId: string
  parentId?: string
}

export interface UpcomingItem {
  block: Block
  loc: { kind: 'list'; listId: string } | { kind: 'day'; day: DayKey }
  parentId?: string
  daysLeft: number
  /** True when the item is already sitting on a planned day of this week (Mon–Weekend). */
  onWeek: boolean
}

export interface WaitingItem {
  block: Block
  loc:
    | { kind: 'list'; listId: string }
    | { kind: 'day'; day: DayKey }
    | { kind: 'entry'; listId: string; entryId: string }
    | { kind: 'column'; listId: string; columnId: string }
    | { kind: 'schedule'; listId: string; date: string }
  parentId?: string
  /** Days until followUp (negative if past); undefined when no followUp date is set. */
  daysToFollowUp?: number
}

/** Open to-dos on pages (not yet on a day) due on the given day, earliest time first. */
export function dueOnPages(lists: { id: string; items?: Block[] }[], day: string): Placed[] {
  const out: Placed[] = []
  const walk = (blocks: Block[], listId: string, parentId?: string) => {
    for (const b of blocks) {
      if (b.type === 'todo' && !b.done && b.due && dueDay(b.due) === day) out.push({ block: b, listId, parentId })
      if (b.children?.length) walk(b.children, listId, b.id)
    }
  }
  for (const l of lists) walk(l.items ?? [], l.id)
  return out.sort((a, b) => (dueTime(a.block.due!) || '99').localeCompare(dueTime(b.block.due!) || '99'))
}

/**
 * Open to-dos with a `due` date from overdue up to `windowDays` ahead across pages and this week.
 * Deduplicated by block id (week placement wins over page copy), sorted soonest first.
 */
export function upcomingDue(data: AppData, today: string, windowDays = 30): UpcomingItem[] {
  const seen = new Set<string>()
  const out: UpcomingItem[] = []
  const take = (blocks: Block[] | undefined, loc: UpcomingItem['loc'], onWeek: boolean, parentId?: string) => {
    for (const b of blocks ?? []) {
      if (b.type === 'todo' && !b.done && b.due && !seen.has(b.id)) {
        const daysLeft = daysUntilDue(b.due, today)
        if (daysLeft <= windowDays) {
          seen.add(b.id)
          out.push({ block: b, loc, parentId, daysLeft, onWeek })
        }
      }
      if (b.children?.length) take(b.children, loc, onWeek, b.id)
    }
  }
  for (const d of DAY_KEYS) {
    take(data.week.days[d], { kind: 'day', day: d }, d !== 'notes')
  }
  for (const l of data.lists) {
    take(l.items, { kind: 'list', listId: l.id }, false)
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || (dueTime(a.block.due!) || '99').localeCompare(dueTime(b.block.due!) || '99'))
}

/** Open to-dos marked `waitingOn` across the week and pages, earliest follow-up first. */
export function waitingItems(data: AppData, today: string): WaitingItem[] {
  const seen = new Set<string>()
  const out: WaitingItem[] = []
  const take = (blocks: Block[] | undefined, loc: WaitingItem['loc'], parentId?: string) => {
    for (const b of blocks ?? []) {
      if (b.type === 'todo' && !b.done && b.waitingOn?.trim() && !seen.has(b.id)) {
        seen.add(b.id)
        out.push({
          block: b,
          loc,
          parentId,
          daysToFollowUp: b.followUp ? daysUntilDue(b.followUp, today) : undefined,
        })
      }
      if (b.children?.length) take(b.children, loc, b.id)
    }
  }
  for (const d of DAY_KEYS) take(data.week.days[d], { kind: 'day', day: d })
  for (const l of data.lists) {
    take(l.items, { kind: 'list', listId: l.id })
    for (const c of l.columns ?? []) take(c.blocks, { kind: 'column', listId: l.id, columnId: c.id })
    for (const e of l.entries ?? []) take(e.blocks, { kind: 'entry', listId: l.id, entryId: e.id })
    for (const [date, bs] of Object.entries(l.schedule ?? {})) take(bs, { kind: 'schedule', listId: l.id, date })
  }
  return out.sort((a, b) => (a.daysToFollowUp ?? Infinity) - (b.daysToFollowUp ?? Infinity))
}
