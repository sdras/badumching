import type { AppData, Block, List } from '../../src/types'
import { INK, validStrokes } from '../../src/ink'
import { awaiting, laneBlocks, platformIds, stageOf, stateOf, weekTally, withStage, PLATFORMS_FIELD, STAGES, type Stage } from '../../src/social'
import { dayDate, parseISODate, toISODate, weekStart } from '../../src/week'
import { accentOf, escapeHtml, multilineText, plainText } from './planner'

// Only the open page's three weeks of previews and one page of detail cross the AppLoad socket.
const DAYS = 3 * 7
// Keep the three visible posts within the socket budget. Never edit a truncated preview.
const MAX_POST = 10_000
const PER_PAGE = 3

export interface SocialCursor {
  listId: string
  start?: string
  date?: string
  tab?: 'day' | 'idea' | 'draft' | 'confirm'
  page?: number | 'last'
}

const validDate = (s?: string): s is string => !!s && /^\d{4}-\d\d-\d\d$/.test(s) && toISODate(parseISODate(s)) === s
const label = (d: Date, year = false) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: year ? 'numeric' : undefined })
const title = (b: Block) => plainText(b.text) || (b.ink ? 'Handwritten post' : 'Untitled post')

// The tablet edits plain text and line breaks. Leave links and inline formatting to the web editor.
function postText(block: Block) {
  const text = multilineText(block.text)
  const formatted = /<\/?[a-z][^>]*>/i.test(block.text.replace(/<br\s*\/?>/gi, ''))
  return {
    text: text.slice(0, MAX_POST),
    readOnly: text.length > MAX_POST ? 'Long post preview. Edit the full text in the web app.'
      : formatted ? 'Edit formatted text in the web app.' : '',
  }
}

export function socialView(d: AppData, now: Date, cursor: SocialCursor) {
  const lists = d.lists.filter((l) => l.kind === 'social')
  const list = lists.find((l) => l.id === cursor.listId)
  if (!list) return null

  // Follow today until the reader explicitly browses. The planner may already be on next week.
  const today = toISODate(now)
  const start = weekStart(validDate(cursor.start) ? parseISODate(cursor.start) : now)
  const first = parseISODate(start)
  const last = dayDate(start, DAYS - 1)
  const selected = validDate(cursor.date) ? cursor.date : today
  const date = selected < start ? start : selected > toISODate(last) ? toISODate(last) : selected
  const days = Array.from({ length: DAYS }, (_, i) => {
    const day = dayDate(start, i)
    const iso = toISODate(day)
    const posts = list.schedule?.[iso] ?? []
    return {
      date: iso,
      number: day.getDate(),
      month: !i || day.getDate() === 1 ? day.toLocaleDateString('en-US', { month: 'short' }) : '',
      today: iso === today,
      count: posts.length,
      posts: posts.slice(0, 2).map((b) => ({ text: title(b).slice(0, 60), state: stateOf(b, iso, today) })),
    }
  })

  const ideas = laneBlocks(list, 'idea')
  const drafts = laneBlocks(list, 'draft')
  const late = awaiting(list, today)
  const tab = cursor.tab ?? 'day'
  const rows =
    tab === 'idea' ? ideas
    : tab === 'draft' ? drafts
    : tab === 'confirm' ? late
    : (list.schedule?.[date] ?? []).map((block) => ({ block, date }))
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE))
  const page = cursor.page === 'last' ? pages - 1 : Math.max(0, Math.min(pages - 1, Math.trunc(cursor.page || 0)))
  const monday = weekStart(parseISODate(date))
  const tags = weekTally(list, monday, today).map(({ tag, count }) => ({
    id: tag.id, name: tag.name.slice(0, 80), count, target: tag.target ?? 0,
  }))
  const shift = (n: number) => ({ start: toISODate(dayDate(start, n)), date: toISODate(dayDate(date, n)) })
  return {
    accent: accentOf(d.settings.accent),
    maxPost: MAX_POST,
    ink: INK,
    listId: list.id,
    name: list.name.trim().slice(0, 120) || 'Social calendar',
    nextId: lists.length > 1 ? lists[(lists.indexOf(list) + 1) % lists.length].id : '',
    start, date, days, tab, page, pages, tags,
    range: `${label(first, first.getFullYear() !== last.getFullYear())} – ${label(last, true)}`,
    previous: shift(-7),
    next: shift(7),
    selected: parseISODate(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
    week: label(parseISODate(monday)),
    newStage: tab === 'idea' || tab === 'draft' ? tab : date < today ? 'posted' : 'scheduled',
    ideas: ideas.length, drafts: drafts.length, confirm: late.length,
    rows: rows.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map(({ block, date: on }) => ({
      id: block.id,
      inkId: block.ink?.id ?? '',
      date: on ?? '',
      when: on ? label(parseISODate(on), on.slice(0, 4) !== today.slice(0, 4)) : '',
      ...postText(block),
      stage: stageOf(block, !!on),
      state: on ? stateOf(block, on, today) : stageOf(block, false),
      platforms: platformIds(block),
    })),
  }
}

// The original location is part of the edit. A tap on a stale row must never move a post
// another device has since rescheduled or turn a missing post into a new one.
export interface PostEdit {
  listId: string
  date: string // empty for a lane
  id?: string
  to?: string // empty takes it off the calendar
  text?: string
  stage?: Stage
  platforms?: string[]
  inkId?: string
  strokes?: number[][] // absent preserves ink, [] explicitly removes it
}

// Fetch a single page on opening a sheet. Calendar refreshes only carry revision IDs.
export function readInk(d: AppData, { listId, date, id, inkId }: PostEdit) {
  const list = d.lists.find((l) => l.id === listId && l.kind === 'social')
  const source = date ? list?.schedule?.[date] : list?.items
  const ink = source?.find((b) => b.id === id)?.ink
  if (!ink || ink.id !== inkId || !validStrokes(ink.strokes) || !ink.strokes.length) return null
  return ink.strokes
}

export function editPost(d: AppData, edit: PostEdit, newId: string): AppData {
  const { listId, date, id, to, stage, platforms } = edit
  const list = d.lists.find((l) => l.id === listId && l.kind === 'social')
  if (!list || (date !== '' && !validDate(date))) return d
  const source = date ? list.schedule?.[date] ?? [] : list.items
  const existing = source.find((b) => b.id === id)
  const put = (l: List, at: string, items: Block[]): List =>
    at ? { ...l, schedule: { ...l.schedule, [at]: items } } : { ...l, items }
  let next: List
  if (to !== undefined) {
    if (!existing || to === date || (to !== '' && !validDate(to))) return d
    // Pencilling an idea onto a day leaves it an idea. Scheduled posts return to Drafts.
    const current = stageOf(existing, !!date)
    const moved = { ...existing, ...withStage(existing, !to && current !== 'idea' ? 'draft' : current) }
    const dest = to ? list.schedule?.[to] ?? [] : list.items
    next = put(put(list, date, source.filter((b) => b !== existing)), to, [...dest, moved])
  } else {
    if (stage !== undefined && (!STAGES.includes(stage) || (!date && stage !== 'idea' && stage !== 'draft'))) return d
    if (id !== undefined && !existing) return d
    const text = edit.text?.replace(/\r\n?/g, '\n').trim()
    if (!existing && !stage) return d
    const post: Block = existing ?? { id: newId, type: 'bullet', text: '' }
    let ink = post.ink
    if (edit.strokes !== undefined) {
      if ((edit.inkId ?? '') !== (post.ink?.id ?? '') || !validStrokes(edit.strokes)) return d
      ink = edit.strokes.length ? { id: newId, strokes: edit.strokes } : undefined
    }
    let html = post.text
    if (text !== undefined) {
      const original = postText(post)
      if (text.length > MAX_POST || original.readOnly) return d
      if (text !== original.text) html = escapeHtml(text).replace(/\n/g, '<br>')
    }
    // Allow status changes on old untitled cards, but never erase the last content.
    if (!ink && (!existing || post.ink || text !== undefined) && !plainText(html)) return d
    const fields = stage ? withStage(post, stage).fields! : { ...post.fields }
    if (platforms) {
      const allowed = new Set(list.tags?.map((t) => t.id))
      fields[PLATFORMS_FIELD] = [...new Set(platforms.filter((p) => allowed.has(p)))].join(',')
    }
    const sameStage = !stage || stage === stageOf(post, !!date)
    if (existing && ink === existing.ink && html === existing.text && sameStage && fields[PLATFORMS_FIELD] === existing.fields?.[PLATFORMS_FIELD]) return d
    const saved = { ...post, text: html, fields }
    if (ink) saved.ink = ink
    else delete saved.ink
    next = put(list, date, existing ? source.map((b) => b === existing ? saved : b) : [...source, saved])
  }
  return { ...d, lists: d.lists.map((l) => l === list ? next : l) }
}
