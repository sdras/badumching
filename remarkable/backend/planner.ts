/**
 * What the tablet does to a planner document, and what it draws from one. Pure: no clock, disk or
 * network, so it is tested like the rest of the planner. The rules (settling checked items, moving a
 * block with its children) are the web store's; the week and ordering code is shared, not copied.
 */
import type { AppData, Block, DayKey, Week } from '../../src/types'
import { DAY_KEYS, WEEKDAYS } from '../../src/types'
import { settleDone } from '../../src/order'
import { dayDate, formatWeekTitle, isWeekend, toISODate, weekStart } from '../../src/week'

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** Block text is inline HTML; this is what a person reads. (src/text.ts needs a DOM, which there isn't here.) */
export function multilineText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? whole
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
    })
    .replace(/\r\n?/g, '\n')
    .trim()
}

export function plainText(html: string): string {
  return multilineText(html).replace(/\s+/g, ' ')
}

/** Typed text as block HTML. */
export const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const withDays = (d: AppData, days: Partial<Week['days']>): AppData => ({
  ...d,
  week: { ...d.week, days: { ...d.week.days, ...days } },
})

/** Check a to-do off, or reopen it, wherever it is nested this week. The same document back when nothing changes. */
export function setDone(d: AppData, id: string, done: boolean): AppData {
  const visit = (blocks: Block[]): Block[] => {
    const i = blocks.findIndex((b) => b.id === id)
    if (i >= 0) {
      if (blocks[i].type !== 'todo' || !!blocks[i].done === done) return blocks
      const next = blocks.map((b) => (b.id === id ? { ...b, done } : b))
      return d.settings.doneToTop ? settleDone(next, new Set([id])) : next
    }
    for (const b of blocks) {
      if (!b.children?.length) continue
      const children = visit(b.children)
      if (children !== b.children) return blocks.map((x) => (x === b ? { ...b, children } : x))
    }
    return blocks
  }
  for (const k of DAY_KEYS) {
    const next = visit(d.week.days[k])
    if (next !== d.week.days[k]) return withDays(d, { [k]: next })
  }
  return d
}

/** Move a top-level item, with anything nested in it, to the end of another day. */
export function moveToDay(d: AppData, id: string, to: DayKey): AppData {
  for (const from of DAY_KEYS) {
    const block = d.week.days[from].find((b) => b.id === id)
    if (!block) continue
    if (from === to) return d
    return withDays(d, { [from]: d.week.days[from].filter((b) => b.id !== id), [to]: [...d.week.days[to], block] })
  }
  return d
}

export function addTodo(d: AppData, day: DayKey, text: string, id: string): AppData {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return d
  return withDays(d, { [day]: [...d.week.days[day], { id, type: 'todo', text: escapeHtml(clean), done: false }] })
}

/* ---------- what the screen shows ---------- */

export interface ItemView {
  id: string
  kind: 'todo' | 'heading' | 'text' | 'rule'
  text: string
  done: boolean
  depth: number
  /** An item from the calendar. */
  event: boolean
  movable: boolean
}

export interface DayView {
  key: DayKey
  label: string
  date: string
  today: boolean
  open: number
  items: ItemView[]
}

export interface WeekView {
  title: string
  intention: string
  accent: string
  socialId: string
  days: DayView[]
}

/** The web app's accent presets (src/components/Sidebar.tsx, which can't load without React); anything else is already a hex colour. */
const ACCENTS: Record<string, string> = {
  iris: '#5b5bd6',
  teal: '#12a594',
  green: '#30a46c',
  amber: '#d97706',
  rose: '#e93d82',
  graphite: '#5c5c66',
}

export const accentOf = (accent: string): string => /^#[0-9a-f]{6}$/i.test(accent) ? accent : (ACCENTS[accent] ?? '#5b5bd6')

/** An imported meeting carries its time as a leading bold run (see BlockItem). */
const MEETING_TIME = /^<b>[^<]*<\/b>\s*/

const MAX_TEXT = 400
/** The socket to the screen carries one message at a time, so a runaway list is cut rather than dropped. */
const MAX_ITEMS = 200

function itemsOf(blocks: Block[], hideTimes: boolean): ItemView[] {
  const out: ItemView[] = []
  const walk = (list: Block[], depth: number) => {
    let n = 0
    for (const b of list) {
      n = b.type === 'number' ? n + 1 : 0
      const own = plainText(hideTimes && b.eventId ? b.text.replace(MEETING_TIME, '') : b.text).slice(0, MAX_TEXT) || (b.ink ? 'Handwritten note' : '')
      const text =
        b.type === 'bullet' ? `•  ${own}`
        : b.type === 'number' ? `${n}.  ${own}`
        : b.type === 'image' ? own || 'Picture'
        : b.type === 'table' ? 'Table'
        : b.type === 'calendar' ? 'Calendar'
        : own
      out.push({
        id: b.id,
        kind: b.type === 'todo' || b.type === undefined ? 'todo' : b.type === 'h1' || b.type === 'h2' ? 'heading' : b.type === 'rule' ? 'rule' : 'text',
        text,
        done: !!b.done,
        depth,
        event: !!b.eventId,
        movable: depth === 0,
      })
      if (b.children?.length && !b.collapsed) walk(b.children, depth + 1)
    }
  }
  walk(blocks, 0)
  return out.slice(0, MAX_ITEMS)
}

export function weekView(d: AppData, now: Date): WeekView {
  const { start, days } = d.week
  const current = start === weekStart(now)
  const day = (key: DayKey, label: string, date: string, today: boolean): DayView => {
    const items = itemsOf(days[key] ?? [], !!d.settings.hideMeetingTimes)
    return { key, label, date, today, open: items.filter((i) => i.kind === 'todo' && !i.done).length, items }
  }
  return {
    title: `Week of ${formatWeekTitle(start)}`,
    intention: plainText(d.week.intention ?? ''),
    accent: accentOf(d.settings.accent),
    socialId: d.lists.find((l) => l.kind === 'social')?.id ?? '',
    days: [
      ...WEEKDAYS.map((w) => {
        const date = dayDate(start, w.offset)
        return day(w.key, w.label, String(date.getDate()), toISODate(date) === toISODate(now))
      }),
      day('weekend', 'Weekend', `${dayDate(start, 5).getDate()}–${dayDate(start, 6).getDate()}`, current && isWeekend(now)),
      day('notes', 'Notes', '', false),
    ],
  }
}
