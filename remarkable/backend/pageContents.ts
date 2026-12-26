import type { AppData, Block, BlockType, DayKey, List, Week } from '../../src/types'
import { DAY_KEYS } from '../../src/types'
import { parseEstimate } from '../../src/workback'
import { settleDone } from '../../src/order'
import { parseISODate, weekStart } from '../../src/week'
import { plainText } from './planner'
import { dateLabel, dateOK, descendants, htmlOf, id, invalid, PageBook, PER_PAGE, shift, textForm, type Location, type Result, type Row } from './pageBook'

interface Collection {
  blocks: Block[]
  put(blocks: Block[]): AppData
  list?: List
  archived?: boolean
}

const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Weekend', 'Notes']
const blockNames: Record<BlockType, string> = {
  text: 'Text', todo: 'To-do', bullet: 'Bullet', number: 'Numbered item', h1: 'Heading', h2: 'Subheading',
  goal: 'Goal', toggle: 'Toggle', rule: 'Divider', image: 'Image caption', calendar: 'Calendar', table: 'Table',
}
const labelOf = (item: Block) => plainText(item.text) || (item.ink ? 'Handwritten note' : blockNames[item.type] ?? 'Untitled')
const lastPage = (index: number, per = PER_PAGE) => Math.floor(index / per)
const fresh = (at: Location): Location => ({ ...at, item: undefined, panel: undefined, field: undefined, page: 0 })
const dayIndex = (date: string, start: string) => Math.round((Date.parse(date) - Date.parse(start)) / 86400000)
const fieldsOf = (item: Block, list: List) => (list.cardFields ?? []).flatMap(f => {
  const raw = item.fields?.[f.id]
  if (!raw) return []
  if (f.type === 'tags') return (list.tags ?? []).filter(t => raw.split(',').includes(t.id)).map(t => t.name)
  if (f.type === 'depends') return []
  return [f.type === 'date' ? dateLabel(raw) : f.type === 'estimate' ? raw + ' days' : raw]
}).join('  ·  ')

function lost(b: PageBook) {
  b.title = 'No longer here'
  b.empty = 'The item moved or changed on another device. Go back to refresh.'
}

function update(group: Collection, item: Block, patch: Partial<Block>): Result {
  return { data: group.put(group.blocks.map(x => x === item ? { ...x, ...patch } : x)) }
}

function editor(b: PageBook, group: Collection, type: BlockType, item?: Block, pen = false) {
  const card = b.at.column && !b.at.path?.length
  const title = group.archived ? 'Archived item' : card ? (item ? 'Edit card' : 'New card') : blockNames[type]
  const form = textForm(title, item?.text)
  const allowInk = !group.archived && type !== 'image'
  if (group.archived) form.readOnly = 'Archived week'
  return b.command(pen ? 'Handwrite' : title, ['write', type, item?.id, pen], answer => {
    if (group.archived) return invalid('Archived weeks are read-only.')
    const text = answer.text === form.text && item ? item.text : htmlOf(answer.text!)
    const ink = answer.strokes === undefined ? item?.ink : answer.strokes.length ? { id: id(), strokes: answer.strokes } : undefined
    if (!text && !ink && type !== 'image') return invalid('Add some writing first.')
    if (item) return update(group, item, { text, ink })
    const next: Block = { id: id(), type, text, ...(ink && { ink }), ...(type === 'todo' && { done: false }) }
    const cursor = { ...fresh(b.at), page: lastPage(group.blocks.length, b.at.date && !b.at.path?.length ? 6 : b.per) }
    return { data: group.put([...group.blocks, next]), next: cursor, replace: true, pop: b.at.panel === 'add' ? 1 : 0 }
  }, { ...form, allowInk, pen, ink: item?.ink, hint: card ? 'Card title…' : 'Start writing…', clearable: type === 'image' })
}

function blockRow(b: PageBook, g: Collection, item: Block, index: number): Row {
  const { at } = b
  const detail = (panel: Location['panel']) => b.go('•••', { ...at, item: item.id, panel, page: 0 })
  const type = item.type ?? 'todo'
  const card = at.column && !at.path?.length
  const meta: string[] = []
  const title = labelOf(item)
  if (type === 'rule') return { label: '', key: '', icon: 'rule' }
  if (type === 'calendar' && g.list && !['board', 'journal', 'gantt'].includes(g.list.kind ?? '') && !g.archived) {
    return { ...b.go('Calendar', { ...fresh(at), date: b.today }), meta: 'Open dated items', icon: 'calendar' }
  }
  if (type === 'table') {
    const dest = { ...at, item: item.id, panel: 'table' as const, page: 0 }
    return { ...b.go('Table', dest), meta: (item.rows?.[0] ?? []).map(plainText).join('   ·   ').slice(0, 180), icon: type }
  }
  if (item.ink && item.text) meta.push('Handwriting')
  if (item.children?.length) meta.push(item.children.length + ' nested')
  if (item.minutes) meta.push(item.minutes + ' min')
  if (type === 'goal') {
    const linked = DAY_KEYS.flatMap(day => descendants(b.data.week.days[day])).filter(x => x.goalId === item.id)
    meta.push(linked.filter(x => x.done).length + ' of ' + linked.length + ' complete this week')
  }
  if (card && g.list) meta.push(fieldsOf(item, g.list))
  if (type === 'image') meta.push('View picture on the web')
  const primary = type === 'toggle' && item.children?.length
    ? b.go(title, { ...fresh(at), path: [...at.path ?? [], item.id] })
    : editor(b, g, type, item)
  const row: Row = {
    ...primary, label: (type === 'number' ? (index + 1) + '.  ' : '') + title.slice(0, 320), icon: type,
    meta: meta.filter(Boolean).join('  ·  ').slice(0, 190), done: !!item.done,
  }
  if (type === 'todo' && !g.archived) {
    row.tick = b.command('Check', ['check', item.id, !!item.done], () => {
      const blocks = g.blocks.map(x => x === item ? { ...x, done: !x.done } : x)
      return { data: g.put(b.data.settings.doneToTop ? settleDone(blocks, new Set([item.id])) : blocks) }
    })
  }
  if (!g.archived || item.children?.length) row.extra = detail('details')
  return row
}

function editFields(b: PageBook, g: Collection, item: Block, list: List) {
  const { at } = b
  b.caption = 'Card fields'
  const field = list.cardFields?.find(f => f.id === at.field)
  const fields = item.fields ?? {}
  const put = (key: string, value: string) => update(g, item, { fields: { ...fields, [key]: value } })
  const others = (list.columns ?? []).flatMap(c => c.blocks).filter(x => x !== item)
  if (at.field && !field) return lost(b)
  if (field) {
    const selected = (fields[field.id] ?? '').split(',').filter(Boolean)
    const choices = field.type === 'tags' ? list.tags ?? [] : others.map(x => ({ id: x.id, name: labelOf(x) }))
    b.caption = field.name
    b.empty = 'No options set up on this board.'
    for (const option of choices) {
      const on = selected.includes(option.id)
      const cmd = b.command(option.name, ['pick', option.id, fields[field.id]], () => {
        const next = on ? selected.filter(k => k !== option.id) : [...selected, option.id]
        return put(field.id, next.join(','))
      })
      const row = b.add(cmd)
      row.tick = cmd
      row.done = on
    }
    return
  }
  for (const f of list.cardFields ?? []) {
    const value = fields[f.id] ?? ''
    if (f.type === 'tags' || f.type === 'depends') {
      const selected = value.split(',')
      const choices = f.type === 'tags' ? list.tags ?? [] : others.map(x => ({ id: x.id, name: labelOf(x) }))
      b.add(b.go(f.name, { ...at, field: f.id, page: 0 }), choices.filter(t => selected.includes(t.id)).map(t => t.name).join(', ') || 'Choose…')
    } else b.add(b.input(f.name, ['field', f.id, f.type], value, next => {
      if (next && f.type === 'date' && !dateOK(next)) return invalid('Use YYYY-MM-DD for the date.')
      if (next && f.type === 'estimate') {
        const days = parseEstimate(next)
        return days && Number.isFinite(days) ? put(f.id, String(days)) : invalid('Use a duration like 2d, 1w or 4h.')
      }
      return put(f.id, next)
    }, f.type === 'date' ? 'YYYY-MM-DD' : 'Add a value…', true), value || 'Empty')
  }
}

function blockDetails(b: PageBook, g: Collection, item: Block) {
  const { at, data } = b
  const list = g.list
  b.title = labelOf(item)
  b.caption = blockNames[item.type]
  if (at.panel === 'table') {
    b.caption = 'Table cells'
    for (const [r, row] of (item.rows ?? []).entries()) {
      row.forEach((value, col) => {
        const title = 'Row ' + (r + 1) + '   ·   Column ' + (col + 1)
        const form = textForm(title, value)
        if (g.archived) form.readOnly = 'Archived week'
        const cmd = b.command(plainText(value) || 'Empty cell', ['cell', r, col], a => {
          if (g.archived || form.readOnly) return invalid()
          return update(g, item, { rows: item.rows!.map((cells, i) => i === r ? cells.map((v, j) => j === col ? htmlOf(a.text!) : v) : cells) })
        }, { ...form, clearable: true })
        b.add(cmd, title, 'table')
      })
    }
    return
  }
  if (g.archived) {
    if (item.children?.length) b.add(b.go('Nested items', { ...fresh(at), path: [...at.path ?? [], item.id] }))
    return
  }
  if (at.panel === 'fields' && list) return editFields(b, g, item, list)
  if (at.panel === 'move') {
    b.caption = 'Move to'
    const rest = g.blocks.filter(x => x !== item)
    if (list && at.column && !at.path?.length) {
      for (const col of list.columns ?? []) {
        if (col.id === at.column) continue
        b.add(b.command(col.name, ['move', col.id], () => b.change(list, {
          columns: list.columns!.map(c => c === col ? { ...c, blocks: [...c.blocks, item] } : c.id === at.column ? { ...c, blocks: rest } : c),
        }, { next: { list: list.id, column: col.id, page: lastPage(col.blocks.length) }, replace: true, pop: 1 })), 'Board column', 'board')
      }
    } else {
      DAY_KEYS.forEach((day, index) => {
        if (at.day === day && !at.path?.length) return
        b.add(b.command(dayNames[index], ['move', data.week.id, day], () => {
          const doc = g.put(rest)
          return { data: { ...doc, week: { ...doc.week, days: { ...doc.week.days, [day]: [...doc.week.days[day], item] } } }, back: true, pop: 1 }
        }), 'This week', 'day')
      })
      for (const l of data.lists.filter(x => !x.kind || x.kind === 'list' || x.kind === 'doc')) {
        if (l === list) continue
        b.add(b.command(l.name, ['move', l.id], () => {
          const doc = g.put(rest)
          return { data: { ...doc, lists: doc.lists.map(x => x === l ? { ...l, items: [...x.items, item] } : x) }, back: true, pop: 1 }
        }), 'Page', 'doc')
      }
    }
    return
  }
  if (at.panel === 'link') {
    b.caption = 'Link to a goal'
    b.empty = 'Create a Goal on a page first.'
    const link = (goalId?: string) => ({ ...update(g, item, { goalId }), back: true })
    if (item.goalId) b.add(b.command('Unlink goal', 'unlink', () => link()))
    for (const l of data.lists) {
      for (const goal of descendants(l.items).filter(x => x.type === 'goal' && x.id !== item.id))
        b.add(b.command(labelOf(goal), ['goal', goal.id], () => link(goal.id)), l.name, 'goal')
    }
    return
  }
  const to = (panel: Location['panel']) => ({ ...at, panel, page: 0 })
  b.add({ ...editor(b, g, item.type, item), label: 'Edit writing' }, item.ink ? 'Text and handwriting' : '', 'doc')
  if (at.column && !at.path?.length && list?.cardFields?.length) b.add(b.go('Card fields', to('fields')), fieldsOf(item, list), 'board')
  if (item.type === 'toggle' || item.type === 'goal' || item.children || (at.column && !at.path?.length))
    b.add(b.go('Nested items', { ...fresh(at), path: [...at.path ?? [], item.id] }), (item.children?.length ?? 0) + ' items', 'list')
  if (!at.template) b.add(b.go('Move', to('move')), '', 'move')
  if (item.type !== 'goal') b.add(b.go('Link to goal', to('link')), '', 'goal')
  const pos = g.blocks.indexOf(item)
  for (const step of [-1, 1]) {
    const dest = pos + step
    if (dest < 0 || dest >= g.blocks.length) continue
    b.add(b.command(step < 0 ? 'Move up' : 'Move down', ['reorder', step, g.blocks[dest].id], () => {
      const next = [...g.blocks]
      next.splice(pos, 1)
      next.splice(dest, 0, item)
      return { data: g.put(next), back: true }
    }), labelOf(g.blocks[dest]))
  }
  if (item.type === 'goal') {
    DAY_KEYS.forEach((day, i) => {
      for (const x of descendants(data.week.days[day]).filter(x => x.goalId === item.id))
        b.add(b.go(labelOf(x), { area: 'week', day, week: data.week.id }), dayNames[i] + (x.done ? ' · Done' : ''), 'day')
    })
  }
}

function blocks(b: PageBook, collection: Collection) {
  const { at } = b
  let g = collection
  for (const key of at.path ?? []) {
    const parent = g.blocks.find(i => i.id === key)
    if (!parent) return lost(b)
    b.title = labelOf(parent)
    b.caption = 'Nested items'
    const outer = g
    g = { ...outer, blocks: parent.children ?? [], put: children => update(outer, parent, { children }).data! }
  }
  if (at.item) {
    const item = g.blocks.find(i => i.id === at.item)
    return item ? blockDetails(b, g, item) : lost(b)
  }
  if (!g.archived) {
    const card = at.column && !at.path?.length
    const def = card ? 'text' : at.day || at.date || (g.list?.kind ?? 'list') === 'list' ? 'todo' : 'text'
    if (at.panel === 'add') {
      b.caption = 'Add to this page'
      for (const t of ['text', 'todo', 'bullet', 'number', 'h1', 'h2', 'toggle', 'goal'] as const)
        b.add(editor(b, g, t), '', t)
      return
    }
    b.actions.push({ ...editor(b, g, def), label: card ? '+ Card' : def === 'todo' ? '+ To-do' : '+ Text' }, editor(b, g, def, undefined, true))
    if (!card) b.actions.push(b.go('More +', { ...fresh(at), panel: 'add' }))
  }
  b.empty = g.archived ? 'No items on this day.' : 'Add a line above, or start with handwriting.'
  b.rows.push(...g.blocks.map((item, i) => blockRow(b, g, item, i)))
}

export function renderWeekDay(b: PageBook, week: Week, day: DayKey, archived: boolean) {
  if (!DAY_KEYS.includes(day)) return lost(b)
  b.title = dayNames[DAY_KEYS.indexOf(day)]
  b.caption = (archived ? 'Archive   ·   ' : '') + 'Week of ' + dateLabel(week.start)
  blocks(b, {
    blocks: week.days[day], archived,
    put: items => ({ ...b.data, week: { ...week, days: { ...week.days, [day]: items } } }),
  })
}

function timeline(b: PageBook, list: List) {
  const { at } = b
  const tasks = list.tasks ?? []
  const task = tasks.find(t => t.id === at.task)
  if (at.task && !task) return lost(b)
  if (task) {
    b.title = task.name
    b.caption = dateLabel(task.start) + '  –  ' + dateLabel(task.end)
    const save = (patch: Partial<typeof task>) => b.change(list, { tasks: tasks.map(t => t === task ? { ...t, ...patch } : t) })
    b.add(b.input('Task name', 'name', task.name, name => save({ name })), task.name)
    for (const key of ['start', 'end'] as const) {
      b.add(b.input(key === 'start' ? 'Start date' : 'End date', ['date', key], task[key], value => {
        if (!dateOK(value)) return invalid('Use YYYY-MM-DD.')
        if (key === 'start' ? value > task.end : value < task.start) return invalid('End must be on or after start.')
        return save({ [key]: value })
      }, 'YYYY-MM-DD'), dateLabel(task[key]), 'day')
    }
    for (const n of [-1, 1, -7, 7])
      b.add(b.command((n < 0 ? 'Earlier by ' : 'Later by ') + (Math.abs(n) === 1 ? 'one day' : 'one week'), [n, task.start, task.end],
        () => save({ start: shift(task.start, n), end: shift(task.end, n) })), dateLabel(shift(task.start, n)) + ' – ' + dateLabel(shift(task.end, n)))
    for (const dep of tasks.filter(t => task.dependsOn?.includes(t.id)))
      b.add(b.go(dep.name, { ...at, task: dep.id, page: 0 }), 'Depends on', 'gantt')
    return
  }
  b.layout = 'timeline'
  const first = tasks.map(t => t.start).filter(dateOK).sort()[0]
  const start = at.start ?? weekStart(parseISODate(first ?? b.today))
  b.caption = dateLabel(start) + '  –  ' + dateLabel(shift(start, 20))
  b.empty = 'Add the first task to your timeline.'
  b.actions.push(b.input('+ Task', ['add', b.today], '', name => b.change(list, {
    tasks: [...tasks, { id: id(), name, start: b.today, end: shift(b.today, 7), hue: tasks.length % 6 }],
  }, { next: { ...at, page: lastPage(tasks.length), start: weekStart(parseISODate(b.today)) }, replace: true }), 'Task name'),
    b.go('Notes', { list: list.id, notes: true }))
  for (const [label, day] of [['←', shift(start, -21)], ['Today', weekStart(parseISODate(b.today))], ['→', shift(start, 21)]])
    b.actions.push(b.go(label, { ...at, start: day }, true))
  for (let i = 0; i < 21; i++) b.dates.push({ key: '', label: '', date: shift(start, i), count: 0 })
  for (const t of tasks) {
    const row = b.add(b.go(t.name, { ...at, task: t.id, page: 0 }), dateLabel(t.start) + ' – ' + dateLabel(t.end))
    row.from = dayIndex(t.start, start)
    row.to = dayIndex(t.end, start)
    row.extra = b.go('Show', { ...at, start: weekStart(parseISODate(t.start)) }, true)
  }
}

function board(b: PageBook, list: List) {
  const cols = list.columns ?? []
  const column = cols.find(c => c.id === b.at.column)
  if (b.at.column && !column) return lost(b)
  if (column) {
    b.title = column.name
    b.caption = list.name + '  ·  ' + column.blocks.length + ' cards'
    blocks(b, { list, blocks: column.blocks, put: blocks => b.change(list, { columns: cols.map(c => c === column ? { ...c, blocks } : c) }).data! })
    if (!b.at.item && !b.at.path?.length) b.actions.push(b.input('Rename column', 'rename', column.name, name => b.change(list, {
      columns: cols.map(c => c === column ? { ...c, name } : c),
    })))
    return
  }
  b.caption = 'Board  ·  ' + cols.length + ' columns'
  b.layout = 'board'
  b.empty = 'Add a column to start planning.'
  b.actions.push(b.input('+ Column', 'new-column', '', name => b.change(list, { columns: [...cols, { id: id(), name, blocks: [] }] },
    { next: { ...b.at, page: lastPage(cols.length, 3) }, replace: true }), 'Column name'))
  b.board = cols.map(c => {
    const at = { list: list.id, column: c.id }
    return {
      heading: { ...b.go(c.name, at), count: c.blocks.length },
      cards: c.blocks.slice(0, 5).map(card => ({
        ...b.go(labelOf(card), { ...at, item: card.id, panel: 'details' }), meta: fieldsOf(card, list).slice(0, 150), done: card.done,
      })),
    }
  })
}

function journal(b: PageBook, list: List) {
  const { at } = b
  const entries = list.entries ?? []
  const entry = entries.find(e => e.id === at.entry)
  if (at.entry && !entry) return lost(b)
  if (entry) {
    b.title = dateLabel(entry.date)
    b.caption = list.name
    blocks(b, { list, blocks: entry.blocks, put: blocks => b.change(list, {
      entries: entries.map(e => e === entry ? { ...e, blocks } : e),
    }).data! })
    if (!at.item && !at.path?.length && !at.panel) b.actions.push(b.input('Date', 'date', entry.date, date => dateOK(date)
      ? b.change(list, { entries: entries.map(e => e === entry ? { ...e, date } : e) }) : invalid('Use YYYY-MM-DD.'), 'YYYY-MM-DD'))
    return
  }
  if (at.template) {
    b.title = 'Entry template'
    b.caption = list.name + '  ·  Used for future entries'
    blocks(b, { list, blocks: list.template ?? [], put: template => b.change(list, { template }).data! })
    return
  }
  b.caption = 'Journal  ·  ' + entries.length + (entries.length === 1 ? ' entry' : ' entries')
  b.empty = 'Start today’s entry or set up a template.'
  b.actions.push(b.command('+ Entry', 'entry', () => {
    const clone = (blocks: Block[]): Block[] => blocks.map(x => ({
      ...x, id: id(), children: x.children && clone(x.children),
      ...(x.ink && { ink: { ...x.ink, id: id() } }),
    }))
    const e = { id: id(), date: b.today, blocks: clone(list.template ?? []) }
    return b.change(list, { entries: [e, ...entries] }, { next: { list: list.id, entry: e.id } })
  }), b.go('Template', { list: list.id, template: true }))
  for (const e of entries) {
    const first = e.blocks.find(x => x.text || x.ink)
    b.add(b.go(dateLabel(e.date), { list: list.id, entry: e.id }), first ? labelOf(first) : 'Empty entry', 'journal')
  }
}

export function renderList(b: PageBook, list: List) {
  const { at } = b
  b.title = list.name
  if (list.kind === 'board') return board(b, list)
  if (list.kind === 'journal') return journal(b, list)
  if (list.kind === 'gantt' && !at.notes) return timeline(b, list)
  if (list.kind === 'social') return lost(b)
  if (at.date) {
    if (!dateOK(at.date) || !descendants(list.items).some(x => x.type === 'calendar')) return lost(b)
    b.title = dateLabel(at.date)
    b.caption = list.name
    if (!at.item && !at.panel && !at.path?.length) {
      const start = at.start ?? weekStart(parseISODate(at.date))
      b.layout = 'calendar'
      b.per = 6
      for (let n = 0; n < 21; ++n) {
        const date = shift(start, n)
        b.dates.push({ ...b.go(date, { list: list.id, date, start }, true), date, count: list.schedule?.[date]?.length ?? 0 })
      }
      b.actions.push(b.go('←', { list: list.id, date: shift(at.date, -7), start: shift(start, -7) }, true),
        b.go('Today', { list: list.id, date: b.today }, true), b.go('→', { list: list.id, date: shift(at.date, 7), start: shift(start, 7) }, true))
    }
    const date = at.date
    return blocks(b, { list, blocks: list.schedule?.[date] ?? [], put: items => {
      const schedule = { ...list.schedule }
      if (items.length) schedule[date] = items
      else delete schedule[date]
      return b.change(list, { schedule }).data!
    } })
  }
  b.caption = list.kind === 'gantt' ? 'Timeline notes' : list.goals || b.data.settings.goalsPageId === list.id || list.items.some(i => i.type === 'goal') ?
    'Goals  ·  This week’s progress' : (list.kind ?? 'list') === 'list' ? 'List' : 'Document'
  blocks(b, { list, blocks: list.items, put: items => b.change(list, { items }).data! })
  if (at.panel === 'add' && !at.path?.length && list.kind !== 'gantt' && !list.items.some(i => i.type === 'calendar')) {
    b.add(b.command('Calendar', 'insert-calendar', () => b.change(list, {
      items: [...list.items, { id: id(), type: 'calendar', text: '' }],
    }, { next: { list: list.id, date: b.today }, replace: true })), 'Add a dated planner to this page', 'calendar')
  }
}
