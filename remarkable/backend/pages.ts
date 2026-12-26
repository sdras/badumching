import type { AppData, List, PageKind, Routine } from '../../src/types'
import { DAY_KEYS } from '../../src/types'
import { formatWeekTitle, pendingReviews, repeatLabel, routineDays, ROUTINE_DAYS, stampRoutines, trimRoutine, weekTotals } from '../../src/week'
import { sidebarOrder } from '../../src/order'
import { plainText } from './planner'
import { dateLabel, htmlOf, id, invalid, PageBook, textForm, type Location, type Result } from './pageBook'
import { renderList, renderWeekDay } from './pageContents'

const names: Record<PageKind, string> = { doc: 'Document', list: 'List', board: 'Board', gantt: 'Gantt', journal: 'Journal', social: 'Social' }
const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Weekend', 'Notes']

function createPage(b: PageBook) {
  const { at, data } = b
  b.title = 'New page'
  b.caption = 'Choose a format'
  const folder = data.folders.find(f => f.id === at.folder)
  for (const kind of Object.keys(names) as PageKind[]) {
    const action = b.input('Name your ' + names[kind].toLowerCase(), kind, '', name => {
      if (at.folder && !folder) return invalid()
      const page: List = { id: id(), name, kind, items: [], ...(folder && { folderId: folder.id }) }
      if (kind === 'board') {
        page.columns = ['To do', 'In progress', 'Done'].map(name => ({ id: id(), name, blocks: [] }))
        page.cardFields = [{ id: id(), name: 'Assignee', type: 'person' }, { id: id(), name: 'Due', type: 'date' }, { id: id(), name: 'Description', type: 'text' }]
      }
      if (kind === 'journal') page.entries = []
      if (kind === 'gantt') page.tasks = []
      if (kind === 'social') {
        page.tags = ['Bluesky', 'LinkedIn', 'Substack'].map((name, i) => ({ name, id: id(), color: ['#5b5bd6', '#12a594', '#d97706'][i] }))
      }
      return {
        data: { ...data, lists: [...data.lists, page] },
        ...(kind === 'social' ? { social: page.id, back: true } : { next: { list: page.id }, replace: true }),
      }
    }, 'Page name')
    b.add({ ...action, label: names[kind] }, '', kind)
  }
  if (!at.folder) b.add({ ...b.input('Folder name', 'new-folder', '', name => ({
    data: { ...data, folders: [...data.folders, { id: id(), name }] }, back: true,
  })), label: 'Folder' }, '', 'folder')
}

function library(b: PageBook) {
  const { at, data: d } = b
  const folder = d.folders.find(f => f.id === at.folder)
  if (at.folder && !folder) return missing(b)
  b.title = at.query ? 'Search results' : folder?.name || 'Pages'
  b.caption = at.query ? 'Matching “' + at.query + '”' : folder ? (folder.archive ? 'Archived folder' : 'Folder') : 'Your planner'
  b.empty = at.query ? 'No matching pages.' : 'Add a page to start writing.'
  const find = b.input('Find a page', 'find', at.query ?? '', query => ({ next: { query }, replace: !!at.query }), 'Search page and folder names')
  b.actions.push(b.go('+ New', { area: 'create', folder: at.folder }), { ...find, label: 'Find' })
  const home = !folder && !at.query
  if (home) {
    b.actions.push(b.go('Review', { area: 'review' }), b.go('Routines', { area: 'routines' }))
    b.add(b.command('This Week', 'this-week', () => ({ week: true })), formatWeekTitle(d.week.start), 'day')
  }
  const order = folder ? d.lists.filter(l => l.folderId === folder.id).map(l => l.id) : sidebarOrder(d)
  // Search also includes the contents of folders and archives.
  const keys = at.query ? new Set([...order, ...d.lists.map(l => l.id), ...d.folders.map(f => f.id)]) : order
  const matches = (name: string) => !at.query || name.toLowerCase().includes(at.query.toLowerCase())
  const addFolder = (f: AppData['folders'][number]) => {
    const count = d.lists.filter(l => l.folderId === f.id).length
    b.add(b.go(f.name, { folder: f.id }), (f.archive ? 'Archive' : 'Folder') + '  ·  ' + count + (count === 1 ? ' page' : ' pages'), 'folder')
  }
  for (const key of keys) {
    const f = d.folders.find(f => f.id === key)
    if (f) {
      if (matches(f.name)) addFolder(f)
      continue
    }
    const l = d.lists.find(l => l.id === key)
    if (!l || !matches(l.name)) continue
    const kind = l.kind ?? 'list'
    const title = l.name || 'Untitled page'
    const action = kind === 'social' ? b.command(title, ['social', key], () => ({ social: key })) : b.go(title, { list: key })
    const goals = l.goals || d.settings.goalsPageId === key || l.items.some(i => i.type === 'goal')
    const n = (l.columns ?? []).reduce((sum, c) => sum + c.blocks.length, 0)
    const details = kind === 'journal' ? (l.entries?.[0] ? dateLabel(l.entries[0].date) : '') :
      kind === 'board' ? n + (n === 1 ? ' card' : ' cards') :
      kind === 'gantt' ? (l.tasks?.length ?? 0) + ' tasks' :
      kind === 'social' ? 'Three weeks' : plainText(l.items.find(i => i.text)?.text ?? '')
    b.add(action, [goals ? 'Goals' : names[kind], details].filter(Boolean).join('  ·  '), goals ? 'goal' : kind, b.go('•••', { area: 'file', list: key }))
  }
  if (home) {
    b.add(b.go('Weekly Archive', { area: 'archive' }), d.archive.length + (d.archive.length === 1 ? ' week' : ' weeks'), 'archive')
    for (const f of d.folders.filter(f => f.archive)) addFolder(f)
  }
}

function filePage(b: PageBook, l: List) {
  b.title = l.name
  b.caption = 'Page settings'
  b.add(b.input('Rename page', 'rename', l.name, name => b.change(l, { name }, { back: true })), l.name)
  const destinations = [{ id: '', name: 'Top level', archive: false }, ...b.data.folders]
  for (const f of destinations) {
    if (f.id === (l.folderId ?? '')) continue
    b.add(b.command(f.name, ['file', f.id, l.folderId], () => b.change(l, { folderId: f.id || undefined }, { back: true })),
      f.archive ? 'Move to archive folder' : 'Move to this location', 'folder')
  }
}

function archive(b: PageBook, review: boolean) {
  const { data: d } = b
  const pending = pendingReviews(d.archive)
  b.title = review ? 'Weekly review' : 'Weekly Archive'
  b.caption = review ? (pending.length ? 'Weeks waiting for review' : 'All caught up') : 'Past weeks'
  b.empty = 'Past weeks will appear here after rollover.'
  if (!review) {
    b.actions.push(b.go('Review', { area: 'review' }))
  } else {
    b.actions.push(b.go('Plan from Notes', { area: 'week', day: 'notes', week: d.week.id }))
    b.actions.push(b.input('Weekly intention', ['intention', d.week.id], d.week.intention ?? '', text => ({
      data: { ...d, week: { ...d.week, intention: text.replace(/\s+/g, ' ') } },
    }), 'What matters this week?', true))
  }
  for (const w of review ? (pending.length ? pending : d.archive.slice(0, 1)) : d.archive) {
    const { done, open } = weekTotals(w)
    b.add(b.go('Week of ' + formatWeekTitle(w.start), { area: 'past', week: w.id }),
      [w.start.slice(0, 4), done + ' done', open + ' open', w.reviewed ? 'Reviewed' : ''].filter(Boolean).join('  ·  '), 'archive')
  }
}

function pastWeek(b: PageBook) {
  const { at, data } = b
  const week = data.archive.find(w => w.id === at.week)
  if (!week) return missing(b)
  if (at.day) return renderWeekDay(b, week, at.day, true)
  b.title = 'Week of ' + formatWeekTitle(week.start)
  b.caption = [week.start.slice(0, 4), week.reviewed ? 'Reviewed' : 'Archived', plainText(week.intention ?? '')].filter(Boolean).join('  ·  ')
  if (!week.reviewed) b.actions.push(b.command('Mark reviewed', ['review', week.id], () => ({
    data: { ...data, archive: data.archive.map(w => w === week ? { ...w, reviewed: true } : w) }, back: true,
  })))
  DAY_KEYS.forEach((day, i) => {
    const blocks = week.days[day]
    b.add(b.go(dayNames[i], { ...at, day, page: 0 }), plainText(blocks[0]?.text ?? '') || (blocks.length ? 'Open items' : 'No items'), 'day').count = blocks.length
  })
}

function routines(b: PageBook) {
  const { data: d, at } = b
  const routine = d.routines.find(r => r.id === at.item)
  b.title = 'Routines'
  b.caption = 'Recurring to-dos'
  if (at.item && !routine) return missing(b)
  if (!routine) {
    b.actions.push(b.input('+ Weekday routine', 'new-routine', '', text => {
      const r: Routine = { id: id(), text: htmlOf(text), repeat: 'weekdays' }
      return { data: { ...d, routines: [...d.routines, r], week: stampRoutines(d.week, [r]) } }
    }, 'What repeats every weekday?'))
    for (const r of d.routines) b.add(b.go(plainText(r.text), { area: 'routines', item: r.id }), repeatLabel(r), 'repeat')
    return
  }
  b.title = plainText(routine.text)
  b.caption = 'Repeats ' + repeatLabel(routine)
  const update = (next: Routine): Result => {
    const week = stampRoutines(trimRoutine(d.week, next), [next])
    for (const day of ROUTINE_DAYS) {
      week.days[day] = week.days[day].map(item => item.routineId === next.id && item.text === routine.text ? { ...item, text: next.text } : item)
    }
    return { data: { ...d, routines: d.routines.map(r => r === routine ? next : r), week } }
  }
  const form = textForm('Edit routine', routine.text)
  if (!form.readOnly) b.actions.push(b.command('Rename', 'rename', answer => update({ ...routine, text: htmlOf(answer.text!) }), form))
  const days = routineDays(routine)
  ROUTINE_DAYS.forEach((day, i) => {
    const on = days.includes(day)
    const cmd = b.command(dayNames[i], [day, days], () => {
      const next = on ? days.filter(k => k !== day) : [...days, day]
      return next.length ? update({ ...routine, repeat: 'custom', days: ROUTINE_DAYS.filter(k => next.includes(k)) }) : invalid('Keep at least one day.')
    })
    const row = b.add(cmd, on ? 'Repeats' : 'Off')
    row.tick = cmd
    row.done = on
  })
}

export function missing(b: PageBook) {
  b.title = 'No longer here'
  b.empty = 'This item moved or changed elsewhere. Go back to see the latest version.'
}

export function pageBook(d: AppData, at: Location, now: Date) {
  // Older version-one planners can predate folders or routines.
  if (!d.folders || !d.routines) d = { ...d, folders: d.folders ?? [], routines: d.routines ?? [] }
  const b = new PageBook(d, at, now)
  const l = d.lists.find(l => l.id === at.list)
  if (at.area === 'create') createPage(b)
  else if (at.area === 'archive' || at.area === 'review') archive(b, at.area === 'review')
  else if (at.area === 'past') pastWeek(b)
  else if (at.area === 'routines') routines(b)
  else if (at.area === 'week' && at.day && at.week === d.week.id) renderWeekDay(b, d.week, at.day, false)
  else if (at.area === 'week' || (at.list && !l)) missing(b)
  else if (at.area === 'guide') {
    b.title = 'Tablet guide'
    b.caption = 'Using badumching on paper'
    for (const [title, body] of [
      ['Write', 'Tap Handwrite or the open lines on Social. Use Touch on if your pen registers as touch.'],
      ['Inbox', 'Convert words in a reMarkable notebook named Badumching Inbox. Close it, then tap Inbox in the text editor.'],
      ['Save', 'Tap Add or Save before leaving the editor. Changes sync when connected.'],
      ['Plan the week', 'Open a day, then Edit for notes, goal links and handwriting.'],
      ['Pages', 'Find searches names across folders. Open ••• to rename a page or move it into a folder.'],
      ['Organize', 'Tap a checkbox to complete an item. Tap ••• for details, notes and moves.'],
      ['Read past weeks', 'Open Weekly Archive for past weeks. Review shows finished and open work.'],
      ['Write longer pieces', 'Use the arrows to turn pages. Each item can also hold a page of ink.'],
    ]) b.add(b.command(title, title, () => ({})), body, 'info')
  } else if (l && at.area === 'file') filePage(b, l)
  else if (l) renderList(b, l)
  else library(b)
  return b
}

// This is only navigation history, never a second copy of planner data.
export class PageSession {
  private stack: Location[] = []
  get current() { return this.stack.at(-1) }
  get depth() { return this.stack.length }
  open(location: Location = {}) { this.stack = [location] }
  close() { this.stack = [] }
  back() { this.stack.pop() }
  follow(result: Result) {
    if (result.week) return this.close()
    if (result.back || result.replace) this.back()
    for (let i = 0; i < (result.pop ?? 0); i++) this.back()
    if (result.next) this.stack.push(result.next)
  }
  view(data: AppData, now: Date) {
    if (!this.current) return null
    return { ...pageBook(data, this.current, now).view(), depth: this.depth }
  }
}
