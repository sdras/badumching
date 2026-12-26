import type { AppData, Block, DayKey, List } from '../../src/types'
import { INK, validStrokes, type Ink } from '../../src/ink'
import { stableId, toISODate, parseISODate, dayDate } from '../../src/week'
import { accentOf, escapeHtml, multilineText } from './planner'

export interface Location {
  area?: 'library' | 'create' | 'archive' | 'past' | 'review' | 'routines' | 'guide' | 'week' | 'file'
  folder?: string
  query?: string
  week?: string
  day?: DayKey
  list?: string
  entry?: string
  template?: boolean
  column?: string
  notes?: boolean
  date?: string
  path?: string[]
  item?: string
  panel?: 'details' | 'move' | 'link' | 'table' | 'fields' | 'add'
  field?: string
  task?: string
  start?: string
  page?: number
}

export interface Submission { text?: string; strokes?: number[][] }
export interface Form {
  title: string
  hint?: string
  text: string
  readOnly?: string
  ink?: Ink
  allowInk?: boolean
  pen?: boolean
  clearable?: boolean
  limit?: number
}
export interface Result {
  data?: AppData
  next?: Location
  replace?: boolean
  back?: boolean
  /** Skip any item panels invalidated by a successful change. */
  pop?: number
  week?: boolean
  social?: string
  error?: string
}
export interface Command { label: string; key: string }
export interface Row extends Command {
  meta?: string
  icon?: string
  depth?: number
  extra?: Command
  tick?: Command
  done?: boolean
  from?: number
  to?: number
  count?: number
}
interface Handler {
  form?: Form
  run: (answer: Submission) => Result
}

export const MAX_TEXT = 10000
export const PER_PAGE = 8
export const dateOK = (s: string) => /^\d{4}-\d\d-\d\d$/.test(s) && toISODate(parseISODate(s)) === s
export const shift = (s: string, n: number) => toISODate(dayDate(s, n))
export const dateLabel = (s: string) => dateOK(s) ? parseISODate(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : s
export const htmlOf = (s: string) => escapeHtml(s.trim().replace(/\r\n?/g, '\n')).replace(/\n/g, '<br>')
export const invalid = (error = 'This item changed. Reopen it before saving.') => ({ error })
export const id = () => crypto.randomUUID()

export function textForm(title: string, html = ''): Form {
  const text = multilineText(html)
  const formatted = /<\/?[a-z][^>]*>/i.test(html.replace(/<br\s*\/?>/gi, ''))
  return {
    title, text: text.slice(0, MAX_TEXT),
    readOnly: text.length > MAX_TEXT ? 'Long text preview. Edit on the web.' : formatted ? 'Edit formatted text on the web.' : '',
  }
}

// Handlers stay in the backend. Rebuilding them from the latest document on a
// tap lets us reject stale IDs and only send the selected editor's full payload.
export class PageBook {
  readonly data: AppData
  readonly at: Location
  readonly today: string
  readonly actions: Command[] = []
  readonly rows: Row[] = []
  readonly handlers = new Map<string, Handler>()
  title = 'Pages'
  caption = ''
  empty = 'Nothing here yet.'
  layout: 'lines' | 'board' | 'timeline' | 'calendar' = 'lines'
  board: { heading: Row; cards: Row[] }[] = []
  dates: (Command & { date: string; count: number })[] = []
  per = PER_PAGE
  constructor(data: AppData, at: Location, now: Date) {
    this.data = data
    this.at = at
    this.today = toISODate(now)
  }

  command(label: string, identity: unknown, run: Handler['run'], form?: Form): Command {
    const key = stableId(JSON.stringify([this.at, identity, form?.text, form?.ink?.id, form?.readOnly]))
    this.handlers.set(key, { run, form })
    return { label: label.slice(0, 320), key }
  }

  go(label: string, next: Location, replace = false) {
    return this.command(label, ['go', next, replace], () => ({ next, replace }))
  }

  input(title: string, identity: unknown, text: string, save: (text: string) => Result, hint = '', clearable = false) {
    return this.command(title, identity, (answer) => save(answer.text!.trim()), { title, hint, text, clearable, limit: 500 })
  }

  add(row: Command, meta = '', icon = '', extra?: Command): Row {
    const item: Row = { ...row, meta: meta.slice(0, 190), icon, extra }
    this.rows.push(item)
    return item
  }

  change(list: List, patch: Partial<List>, nav: Result = {}): Result {
    return { ...nav, data: { ...this.data, lists: this.data.lists.map(l => l === list ? { ...l, ...patch } : l) } }
  }

  private handler(key: string) {
    // Pagination and the guide are registered when the visible slice is built.
    if (!this.handlers.has(key)) this.view()
    return this.handlers.get(key)
  }

  submit(key: string, answer?: Submission): Result {
    const handler = this.handler(key)
    if (!handler || !!handler.form !== !!answer) return invalid()
    if (!answer || !handler.form) return handler.run({})
    const f = handler.form
    if (typeof answer.text !== 'string' || answer.text.length > (f.limit ?? MAX_TEXT)) return invalid('Please shorten this text.')
    if (f.readOnly && f.text !== answer.text) return invalid('This text is read-only.')
    if (answer.strokes !== undefined && (!f.allowInk || !validStrokes(answer.strokes))) return invalid('Cannot save these pen strokes.')
    if (!answer.text.trim() && !(answer.strokes ?? f.ink?.strokes)?.length && !f.clearable) return invalid('Add some text or handwriting.')
    return handler.run(answer)
  }

  form(key: string) {
    const f = this.handler(key)?.form
    if (!f) return null
    const { ink, ...rest } = f
    if (ink && !validStrokes(ink.strokes)) return null
    return { ...rest, key, inkId: ink?.id, strokes: ink?.strokes, spec: INK }
  }

  view() {
    const { layout, at } = this
    const count = layout === 'board' ? this.board.length : this.rows.length
    const per = layout === 'board' ? 3 : this.per
    const pages = Math.max(1, Math.ceil(count / per))
    const page = Math.max(0, Math.min(pages - 1, at.page ?? 0))
    const slice = <T>(items: T[]) => items.slice(page * per, (page + 1) * per)
    const turn = (n: number) => this.go(n < 0 ? '←' : '→', { ...at, page: page + n }, true)
    return {
      title: this.title.slice(0, 150), caption: this.caption.slice(0, 220), empty: this.empty,
      accent: accentOf(this.data.settings.accent), layout, today: this.today, selected: at.date,
      guide: this.go('Tablet guide', { area: 'guide' }), rows: slice(this.rows), actions: this.actions, board: slice(this.board), dates: this.dates,
      page, pages, per, count, previous: page ? turn(-1) : null, next: page + 1 < pages ? turn(1) : null,
    }
  }
}

export function descendants(blocks: Block[]): Block[] {
  const flat: Block[] = []
  for (const block of blocks) {
    flat.push(block)
    if (block.children?.length) flat.push(...descendants(block.children))
  }
  return flat
}
