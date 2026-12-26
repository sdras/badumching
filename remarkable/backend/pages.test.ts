import { describe, expect, it } from 'vitest'
import type { AppData, Block, List } from '../../src/types'
import { appendTranscript } from '../../src/ink'
import { emptyWeek } from '../../src/week'
import { weekView } from './planner'
import { pageBook, PageSession } from './pages'
import type { Command, Location, Submission } from './pageBook'

const now = new Date(2026, 11, 25, 10)
const line = (id: string, extra: Partial<Block> = {}): Block => ({ id, text: id, type: 'text', ...extra })
const page = (id: string, extra: Partial<List> = {}): List => ({ id, name: id, items: [], ...extra })
const data = (...lists: List[]): AppData => ({
  version: 1, week: emptyWeek('2026-12-21'), archive: [], folders: [], lists, routines: [],
  settings: { theme: 'light', accent: 'teal' },
})
const strokes = [[49, 36, 50, 40], [600, 120]]
const view = (d: AppData, at: Location = {}) => pageBook(d, at, now).view()
// Simulate a fresh backend lookup on every tap, including after a sync.
const tap = (d: AppData, at: Location, cmd: Command, answer?: Submission) => pageBook(d, at, now).submit(cmd.key, answer)

describe('tablet pages', () => {
  it('orders folders and pages, turns pages, finds archived pages and opens the guide', () => {
    const d = data(...Array.from({ length: 10 }, (_, i) => page('p' + i)), page('Sketches', { folderId: 'old' }))
    d.folders = [{ id: 'f', name: 'Books' }, { id: 'old', name: 'Old', archive: true }]
    d.order = ['f', 'p9', 'p9', 'removed']
    const first = view(d)
    expect(first.rows.slice(0, 4).map(r => r.label)).toEqual(['This Week', 'Books', 'p9', 'p0'])
    expect(first.count).toBe(14)
    const history = new PageSession()
    history.open()
    history.follow(tap(d, {}, first.next!))
    expect(history.depth).toBe(1)
    expect(history.view(d, now)?.rows.map(r => r.label)).toEqual(['p5', 'p6', 'p7', 'p8', 'Weekly Archive', 'Old'])
    history.follow(tap(d, history.current!, history.view(d, now)!.previous!))
    expect(history.view(d, now)?.page).toBe(0)
    expect(tap(d, {}, first.guide).next?.area).toBe('guide')
    const search = tap(d, {}, first.actions[1], { text: 'sketch' }).next!
    expect(view(d, search).rows[0].label).toBe('Sketches')
    expect(view(d, { area: 'archive' }).rows).toHaveLength(0)
  })

  it('opens the week from the home list and uses the synced sidebar order including Social', () => {
    const d = data(page('Post', { kind: 'social' }), page('Notes'), page('Book', { folderId: 'f' }), page('Photos', { folderId: 'f' }))
    d.folders = [{ id: 'f', name: 'Work' }]
    d.order = ['Notes', 'f', 'Photos', 'Post']
    const session = new PageSession()
    session.open()
    const rows = session.view(d, now)!.rows
    expect(rows.map(r => r.label)).toEqual(['This Week', 'Notes', 'Work', 'Post', 'Weekly Archive'])
    expect(tap(d, {}, rows[3]).social).toBe('Post')
    session.follow(tap(d, {}, rows[2]))
    expect(session.view(d, now)!.rows.map(r => r.label)).toEqual(['Book', 'Photos'])
    session.back()
    session.follow(tap(d, {}, rows[0]))
    expect(session.view(d, now)).toBeNull()
    session.open()
    expect(session.view({ ...d, order: ['f', 'Post', 'Notes'] }, now)!.rows.map(r => r.label))
      .toEqual(['This Week', 'Work', 'Post', 'Notes', 'Weekly Archive'])
  })

  it('reopens a web transcription as plain editable text with the original strokes', () => {
    const ink = { id: 'pen', strokes }
    const at = { list: 'p' }
    const text = appendTranscript('', 'First & second\n<Third>')
    const d = data(page('p', { kind: 'doc', items: [line('x', { text, ink })] }))
    const row = view(d, at).rows[0]
    const form = pageBook(d, at, now).form(row.key)!
    expect(form.text).toBe('First & second\n<Third>')
    expect(form.readOnly).toBeFalsy()
    const result = tap(d, at, row, { text: form.text + ' line' })
    expect(result.data!.lists[0].items[0]).toMatchObject({ text: 'First &amp; second<br>&lt;Third&gt; line', ink })
  })

  it('creates every planner page type in a folder and opens Social in its own calendar', () => {
    const d = data()
    d.folders = [{ id: 'f', name: 'Work' }]
    const at: Location = { area: 'create', folder: 'f' }
    const kinds = view(d, at).rows.map(r => {
      const result = tap(d, at, r, { text: 'New ' + r.label })
      const added = result.data!.lists[0]
      expect(added.folderId).toBe('f')
      expect(result.social ?? result.next?.list).toBe(added.id)
      if (added.kind === 'board') expect(added.columns).toHaveLength(3)
      return added.kind
    })
    expect(kinds.sort()).toEqual(['board', 'doc', 'gantt', 'journal', 'list', 'social'])
  })

  it('keeps ink on legacy to-dos, rejects stale or invalid writes and only sends ink to the editor', () => {
    const at = { list: 'p' }
    const d = data(page('p'))
    const add = view(d, at).actions[1]
    expect(tap(d, at, add, { text: '', strokes: [[1501, 0]] }).error).toBeTruthy()
    expect(tap(d, at, add, { text: '', strokes: [[1, 2, 3]] }).error).toBeTruthy()
    const inked = tap(d, at, add, { text: '', strokes }).data!
    const row = view(inked, at).rows[0]
    expect(JSON.stringify(row)).not.toContain('strokes')
    expect(pageBook(inked, at, now).form(row.key)?.strokes).toEqual(strokes)
    const checked = tap(inked, at, row.tick!).data!
    const typed = tap(checked, at, row, { text: 'A & B\n<raw>' }).data!
    expect(typed.lists[0].items[0]).toMatchObject({ text: 'A &amp; B<br>&lt;raw&gt;', done: true, ink: { strokes } })
    expect(tap(typed, at, row, { text: 'old value' }).error).toBeTruthy()
    expect(tap(data(), at, row, { text: 'gone' }).error).toBeTruthy()
  })

  it('preserves formatted text while annotating and edits table cells separately', () => {
    const at = { list: 'p' }
    const d = data(page('p', { kind: 'doc', items: [
      line('a', { text: '<b>Title</b>' }), line('table', { type: 'table', rows: [['Name', 'Time'], ['Pen', '3']] }),
    ] }))
    const [a, table] = view(d, at).rows
    expect(tap(d, at, a, { text: 'Changed' }).error).toBeTruthy()
    const written = tap(d, at, a, { text: 'Title', strokes }).data!
    expect(written.lists[0].items[0]).toMatchObject({ text: '<b>Title</b>', ink: { strokes } })
    const cells = tap(written, at, table).next!
    const updated = tap(written, cells, view(written, cells).rows[3], { text: '4' }).data!
    expect(updated.lists[0].items[1].rows).toEqual([['Name', 'Time'], ['Pen', '4']])
  })

  it('writes on the selected day of a 21-day document calendar', () => {
    const at = { list: 'p' }
    const d = data(page('p', { kind: 'doc', items: [line('dates', { type: 'calendar' })] }))
    const cal = tap(d, at, view(d, at).rows[0]).next!
    const dates = view(d, cal).dates
    expect(dates).toHaveLength(21)
    const day = tap(d, cal, dates[12]).next!
    expect(view(d, day).dates[0].date).toBe(dates[0].date)
    const handwrite = view(d, day).actions.find(a => a.label === 'Handwrite')!
    const next = tap(d, day, handwrite, { text: '', strokes }).data!
    expect(next.lists[0].schedule?.['2027-01-02'][0].ink?.strokes).toEqual(strokes)
  })

  it('makes independent journal entries from nested templates', () => {
    const at = { list: 'j' }
    const template = [line('top', { type: 'toggle', children: [line('child')] })]
    const d = data(page('j', { kind: 'journal', template }))
    const result = tap(d, at, view(d, at).actions[0])
    const entry = result.data!.lists[0].entries![0]
    expect(entry.date).toBe('2026-12-25')
    expect(entry.blocks[0].id).not.toBe('top')
    expect(entry.blocks[0].children![0].id).not.toBe('child')
    const nested = { ...result.next, path: [entry.blocks[0].id] }
    const next = tap(result.data!, nested, view(result.data!, nested).rows[0], { text: 'Journal' }).data!
    expect(next.lists[0].entries![0].blocks[0].children![0].text).toBe('Journal')
    expect(next.lists[0].template).toEqual(template)
  })

  it('moves intact board cards and updates a single field', () => {
    const card = line('a', { goalId: 'goal', fields: { who: 'Lee' }, ink: { id: 'pen', strokes } })
    const d = data(page('p', { kind: 'board', columns: [{ id: 'a', name: 'To do', blocks: [card] }, { id: 'b', name: 'Done', blocks: [] }],
      cardFields: [{ id: 'who', name: 'Person', type: 'person' }] }))
    const at = { list: 'p', column: 'a', item: 'a' }
    const fields: Location = { ...at, panel: 'fields' }
    const edit = tap(d, fields, view(d, fields).rows[0], { text: 'Sam' }).data!
    const move: Location = { ...at, panel: 'move' }
    const moved = tap(edit, move, view(edit, move).rows[0]).data!
    expect(moved.lists[0].columns![0].blocks).toEqual([])
    expect(moved.lists[0].columns![1].blocks).toEqual([{ ...card, fields: { who: 'Sam' } }])
  })

  it('validates dates and shifts Gantt tasks with their original dependencies', () => {
    const at = { list: 'p', task: 't' }
    const d = data(page('p', { kind: 'gantt', tasks: [{ id: 't', name: 'Design', start: '2026-12-30', end: '2027-01-03', dependsOn: ['x'] }] }))
    const rows = view(d, at).rows
    for (const text of ['2027-02-30', '2027-01-06']) expect(tap(d, at, rows[1], { text }).error).toBeTruthy()
    const next = tap(d, at, rows[6]).data!
    expect(next.lists[0].tasks![0]).toMatchObject({ start: '2027-01-06', end: '2027-01-10', dependsOn: ['x'] })
    expect(view(next, { list: 'p' }).dates).toHaveLength(21)
  })

  it('supports routines, weekly ink, goal links and read-only archives', () => {
    const d = data(page('p', { items: [line('goal', { type: 'goal' })] }))
    const routines: Location = { area: 'routines' }
    const r = tap(d, routines, view(d, routines).actions[0], { text: 'Stretch' }).data!
    expect(r.week.days.fri[0].text).toBe('Stretch')
    const day: Location = { area: 'week', week: r.week.id, day: 'mon' }
    const written = tap(r, day, view(r, day).actions[1], { text: '', strokes }).data!
    expect(weekView(written, now).days[0].items.at(-1)?.text).toBe('Handwritten note')
    const link: Location = { ...day, item: written.week.days.mon[1].id, panel: 'link' }
    const linked = tap(written, link, view(written, link).rows[0]).data!
    expect(linked.week.days.mon[1].goalId).toBe('goal')
    const previous = { ...d, archive: [linked.week] }
    const past: Location = { ...day, area: 'past' }
    const row = view(previous, past).rows[1]
    expect(row.tick).toBeUndefined()
    expect(pageBook(previous, past, now).form(row.key)?.allowInk).toBe(false)
    expect(tap(previous, past, row, { text: 'Attempt' }).error).toBeTruthy()
  })
})
