import { describe, expect, it } from 'vitest'
import type { AppData, Block, List } from '../../src/types'
import { emptyWeek } from '../../src/week'
import { weekView } from './planner'
import { editPost, readInk, socialView } from './social'

const now = new Date(2026, 11, 25, 10)
const date = '2026-12-25'
const listId = 'social'
const post = (id: string, status?: string): Block => ({
  id, type: 'bullet', text: '<b>' + id + '</b> &amp; more',
  fields: { platforms: 'x', ...(status && { status }) },
})
function doc(page: Partial<List> = {}): AppData {
  return {
    version: 1, week: emptyWeek('2026-12-28'), archive: [], folders: [], routines: [],
    settings: { accent: 'teal', theme: 'light' },
    lists: [
      { id: 'doc', kind: 'doc', name: 'Writing', items: [], schedule: { [date]: [post('doc-item')] } },
      { id: listId, name: 'Posts', kind: 'social', items: [], tags: [{ id: 'x', name: 'X', target: 2, color: '#333' }], ...page },
    ],
  }
}

describe('Social on the tablet', () => {
  it('only offers Social pages, including empty pages, and handles a page disappearing', () => {
    const d = doc()
    expect(weekView(d, now).socialId).toBe(listId)
    expect(socialView(d, now, { listId: 'doc' })).toBeNull()
    expect(socialView(d, now, { listId })).toMatchObject({ nextId: '', rows: [], ideas: 0, drafts: 0, confirm: 0 })
    d.lists.push({ id: 'other', kind: 'social', name: 'Other', items: [] })
    expect(socialView(d, now, { listId })?.nextId).toBe('other')
    expect(socialView(d, now, { listId: 'other' })?.nextId).toBe(listId)
    d.lists = d.lists.slice(0, 1)
    expect(weekView(d, now).socialId).toBe('')
    expect(socialView(d, now, { listId })).toBeNull()
  })

  it('starts on the real Monday despite a head start, with separate weekend days and week steps over New Year', () => {
    const d = doc()
    const v = socialView(d, now, { listId })!
    expect(v.days).toHaveLength(21)
    expect(v.days[0].date).toBe('2026-12-21')
    expect(v.days.slice(4, 7).map((day) => day.number)).toEqual([25, 26, 27])
    expect(v.days.filter((day) => day.today).map((day) => day.date)).toEqual([date])
    expect(v.days.at(-1)?.date).toBe('2027-01-10')
    expect(v.range).toBe('Dec 21, 2026 – Jan 10, 2027')
    expect(socialView(d, now, { listId, date: '2027-01-11' })?.date).toBe('2027-01-10')
    const shifted = socialView(d, now, { listId, ...v.next })!
    expect(shifted).toMatchObject({ start: '2026-12-28', date: '2027-01-01', previous: { start: v.start, date } })
    expect(shifted.days[4].month).toBe('Jan')
    expect(socialView(d, now, { listId, date: '2026-12-23' })?.newStage).toBe('posted')
  })

  it('shows the same lanes, confirmations and selected week targets as the web calendar', () => {
    const d = doc({
      items: [post('loose'), post('writing', 'draft')],
      schedule: {
        '2026-12-23': [post('past', 'scheduled'), post('bare')],
        [date]: [post('today', 'posted'), post('later', 'idea')],
        '2026-12-28': [post('next', 'draft')],
      },
    })
    const v = socialView(d, now, { listId })!
    expect(v).toMatchObject({ ideas: 2, drafts: 3, confirm: 2, tags: [{ name: 'X', count: 2, target: 2 }] })
    expect(v.days[2].posts).toEqual([{ text: 'past & more', state: 'unconfirmed' }, { text: 'bare & more', state: 'lapsed' }])
    expect(socialView(d, now, { listId, tab: 'confirm' })?.rows.map((r) => r.id)).toEqual(['past', 'bare'])
    expect(socialView(d, now, { listId, tab: 'idea' })?.rows.map((r) => r.date)).toEqual(['', date])
    expect(socialView(d, now, { listId, date: '2026-12-28' })?.tags[0].count).toBe(0)
  })

  it('pages crowded days without sending the entire schedule to QML', () => {
    const d = doc({ schedule: { [date]: Array.from({ length: 1000 }, (_, i) => post(String(i))) } })
    const v = socialView(d, now, { listId, page: 'last' })!
    expect(v.days[4].count).toBe(1000)
    expect(v.days[4].posts).toHaveLength(2)
    expect(v.rows.map((r) => r.id)).toEqual(['999'])
    expect(socialView(d, now, { listId, page: 10000 })?.page).toBe(v.page)
    expect(JSON.stringify(v).length).toBeLessThan(10000)
  })

  it('pencils in an older idea, changes its status, then returns it to Drafts with its notes intact', () => {
    const idea = { ...post('idea'), children: [post('note')] }
    const d = doc({ items: [idea] })
    const placed = editPost(d, { listId, date: '', id: idea.id, to: date }, '')
    expect(placed.lists[1].items).toEqual([])
    expect(placed.lists[1].schedule?.[date][0].fields?.status).toBe('idea')
    const sent = editPost(placed, { listId, date, id: idea.id, stage: 'posted' }, '')
    const moved = editPost(sent, { listId, date, id: idea.id, to: '' }, '')
    expect(moved.lists[1].items).toEqual([{ ...idea, fields: { status: 'draft', platforms: 'x' } }])
    expect(moved.lists[0]).toBe(d.lists[0])
    expect(moved.week).toBe(d.week)
    expect(d.lists[1].items).toEqual([idea])
  })

  it('keeps paragraphs and literal markup when a long draft is reopened, edited and scheduled', () => {
    const text = 'Why <svg> & CSS?\n\n' + 'The next sentence. '.repeat(100).trim()
    const add = { listId, date: '', stage: 'draft' as const, text: text.replace(/\n/g, '\r\n') }
    const draft = editPost(doc(), add, 'p')
    const row = socialView(draft, now, { listId, tab: 'draft' })!.rows[0]
    expect(row).toMatchObject({ text, readOnly: '' })
    expect(draft.lists[1].items[0].text).toBe('Why &lt;svg&gt; &amp; CSS?<br><br>' + text.split('\n\n')[1])
    const placed = editPost(draft, { listId, date: '', id: row.id, to: date }, '')
    const revised = editPost(placed, { listId, date, id: row.id, text: row.text + '\nOne last thought.', stage: 'scheduled' }, '')
    const v = socialView(revised, now, { listId })!
    expect(v.rows[0]).toMatchObject({ id: 'p', text: text + '\nOne last thought.', stage: 'scheduled' })
    expect(v.days[4].posts[0].text).toMatch(/^Why <svg> & CSS\? The next/)
    expect(editPost(revised, { listId, date, id: 'p', text: '  ' }, '')).toBe(revised)
    expect(editPost(revised, { listId, date, id: 'p', text: v.rows[0].text }, '')).toBe(revised)
  })

  it('keeps notes and fields on text edits and never overwrites formatted or truncated posts', () => {
    const item = { ...post('editable', 'draft'), text: 'A<br />B', children: [post('note')] }
    const d = doc({ items: [item, post('bold', 'draft'), { ...post('long', 'draft'), text: 'x'.repeat(11000) }] })
    const v = socialView(d, now, { listId, tab: 'draft' })!
    expect(v.rows[0].text).toBe('A\nB')
    const patch = { listId, date: '', text: 'Edited\npost' }
    expect(editPost(d, { ...patch, id: item.id }, '').lists[1].items[0]).toEqual({ ...item, text: 'Edited<br>post' })
    for (const row of v.rows.slice(1)) {
      expect(row.readOnly).toBeTruthy()
      expect(editPost(d, { ...patch, id: row.id }, '')).toBe(d)
      const next = editPost(d, { listId, date: '', id: row.id, stage: 'idea' }, '')
      expect(next.lists[1].items.map((b) => b.text)).toEqual(d.lists[1].items.map((b) => b.text))
    }
    expect(v.rows[2].text).toHaveLength(v.maxPost)
    expect(editPost(d, { ...patch, id: item.id, text: 'x'.repeat(v.maxPost + 1) }, '')).toBe(d)
  })

  it('saves ink alone, loads only the requested revision and keeps it attached through edits and moves', () => {
    const strokes = [[0, 10, 40, 90], [100, 120]]
    const d = editPost(doc(), { listId, date: '', stage: 'draft', strokes }, 'p')
    const draft = d.lists[1].items[0]
    expect(draft).toMatchObject({ text: '', ink: { id: 'p', strokes } })
    const row = socialView(d, now, { listId, tab: 'draft' })!.rows[0]
    expect(row).toMatchObject({ text: '', inkId: 'p' })
    expect(JSON.stringify(row)).not.toContain('strokes')
    const request = { listId, date: '', id: row.id, inkId: row.inkId }
    expect(readInk(d, request)).toEqual(strokes)
    const placed = editPost(d, { ...request, to: date }, '')
    expect(readInk(placed, request)).toBeNull()
    expect(socialView(placed, now, { listId })!.days[4].posts[0].text).toBe('Handwritten post')
    const revised = editPost(placed, { ...request, date, text: 'Headline', platforms: ['x'], stage: 'scheduled' }, '')
    expect(readInk(revised, { ...request, date })).toEqual(strokes)
    const again = editPost(revised, { ...request, date, text: '' }, '')
    expect(again.lists[1].schedule?.[date][0]).toMatchObject({ text: '', ink: draft.ink, fields: { status: 'scheduled', platforms: 'x' } })
  })

  it('allows ink on formatted posts and rejects stale, invalid and destructive edits', () => {
    const original = { ...post('p'), children: [post('note')], ink: { id: 'a', strokes: [[4, 5]] } }
    const d = doc({ items: [original] })
    const request = { listId, date: '', id: 'p', inkId: 'a' }
    const strokes = [[4, 5], [0, 50, 20, 10]]
    const wrote = editPost(d, { ...request, strokes }, 'b')
    expect(wrote.lists[1].items[0]).toEqual({ ...original, ink: { id: 'b', strokes } })
    expect(readInk(wrote, request)).toBeNull()
    expect(editPost(wrote, { ...request, strokes: [] }, 'c')).toBe(wrote)
    expect(editPost(d, { ...request, strokes: [[40]], stage: 'draft' }, 'b')).toBe(d)
    expect(editPost(d, { ...request, strokes: [] }, 'b').lists[1].items[0]).not.toHaveProperty('ink')
    const inkOnly = doc({ items: [{ ...original, text: '' }] })
    expect(editPost(inkOnly, { ...request, strokes: [] }, 'b')).toBe(inkOnly)
    expect(editPost(d, { listId, date, stage: 'draft', strokes: [] }, 'new')).toBe(d)
  })

  it('adds plain text, checks platforms and leaves stale, invalid or unchanged edits alone', () => {
    const d = doc()
    const add = { listId, date, text: '  Q&A <today>  ', stage: 'scheduled' as const, platforms: ['x', 'x', 'gone'] }
    const next = editPost(d, add, 'p')
    expect(next.lists[1].schedule?.[date]).toEqual([{ id: 'p', type: 'bullet', text: 'Q&amp;A &lt;today&gt;', fields: { status: 'scheduled', platforms: 'x' } }])
    expect(editPost(next, { listId, date, id: 'p', stage: 'scheduled' }, '')).toBe(next)
    expect(editPost(next, { listId, date, id: 'p', to: '2027-02-29' }, '')).toBe(next)
    expect(editPost(next, { ...add, id: 'missing' }, '')).toBe(next)
    expect(editPost(d, { ...add, date: '' }, '')).toBe(d)
    expect(editPost(d, { ...add, listId: 'doc' }, '')).toBe(d)
    expect(editPost(d, { ...add, text: ' ' }, '')).toBe(d)
  })
})
