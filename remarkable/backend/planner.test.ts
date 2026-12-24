import { describe, expect, it } from 'vitest'
import type { AppData, Block, DayKey } from '../../src/types'
import { emptyWeek } from '../../src/week'
import { addTodo, moveToDay, plainText, setDone, weekView } from './planner'

const todo = (id: string, text = id, extra: Partial<Block> = {}): Block => ({ id, type: 'todo', text, done: false, ...extra })
function doc(days: Partial<Record<DayKey, Block[]>>, settings: Partial<AppData['settings']> = {}): AppData {
  const week = emptyWeek('2026-12-21')
  return { version: 1, week: { ...week, days: { ...week.days, ...days } }, archive: [], lists: [], folders: [], routines: [], settings: { accent: 'teal', theme: 'light', ...settings } }
}
const ids = (d: AppData, k: DayKey) => d.week.days[k].map((b) => b.id)

describe('plainText', () => {
  it('reads block HTML without a DOM', () => {
    expect(plainText('<b>9:30</b>&nbsp;Design <a href="https://x.y">review</a> &amp; notes<br>two')).toBe('9:30 Design review & notes two')
    expect(plainText('caf&#233; &#x1F941; 3 &lt; 4 &bogus;')).toBe('café 🥁 3 < 4 &bogus;')
    expect(plainText('3 < 4 and 5 > 2')).toBe('3 < 4 and 5 > 2')
  })
})

describe('editing', () => {
  it('checks off a nested to-do and leaves the rest of the document alone', () => {
    const d = doc({ mon: [{ id: 't', type: 'toggle', text: 'Trip', children: [todo('a'), todo('b')] }], tue: [todo('c')] })
    const next = setDone(d, 'b', true)
    expect(next.week.days.mon[0].children?.map((b) => b.done)).toEqual([false, true])
    expect(next.week.days.tue).toBe(d.week.days.tue)
    expect(d.week.days.mon[0].children?.[1].done).toBe(false)
  })

  it('is no change at all when the item is already so, gone, or not a to-do', () => {
    const d = doc({ mon: [todo('a', 'a', { done: true }), { id: 'h', type: 'h1', text: 'Heading' }] })
    expect(setDone(d, 'a', true)).toBe(d)
    expect(setDone(d, 'h', true)).toBe(d)
    expect(setDone(d, 'nope', true)).toBe(d)
    expect(moveToDay(d, 'a', 'mon')).toBe(d)
    expect(addTodo(d, 'mon', '   ', 'x')).toBe(d)
  })

  it('raises a checked item when the planner is set to', () => {
    const d = doc({ mon: [todo('a'), todo('b')] }, { doneToTop: true })
    expect(ids(setDone(d, 'b', true), 'mon')).toEqual(['b', 'a'])
    expect(ids(setDone(doc({ mon: [todo('a'), todo('b')] }), 'b', true), 'mon')).toEqual(['a', 'b'])
  })

  it('moves an item with what is nested in it, and every field it had', () => {
    const block = todo('a', 'a', { goalId: 'g', minutes: 30, children: [todo('kid')] })
    const next = moveToDay(doc({ mon: [block], wed: [todo('w')] }), 'a', 'wed')
    expect(ids(next, 'mon')).toEqual([])
    expect(next.week.days.wed).toEqual([todo('w'), block])
  })

  it('stores typed text as text, never as markup', () => {
    const next = addTodo(doc({}), 'fri', ' a <b>  & c ', 'n')
    expect(next.week.days.fri).toEqual([{ id: 'n', type: 'todo', text: 'a &lt;b&gt; &amp; c', done: false }])
    expect(plainText(next.week.days.fri[0].text)).toBe('a <b> & c')
  })
})

describe('weekView', () => {
  const now = new Date(2026, 11, 24, 10)
  it('dates the days and marks today', () => {
    const v = weekView(doc({ thu: [todo('a'), todo('b', 'b', { done: true })] }), now)
    expect(v.title).toBe('Week of December 21')
    expect(v.accent).toBe('#12a594')
    expect(v.days.map((d) => d.date)).toEqual(['21', '22', '23', '24', '25', '26–27', ''])
    expect(v.days.filter((d) => d.today).map((d) => d.key)).toEqual(['thu'])
    expect(v.days[3].open).toBe(1)
  })

  it('hides meeting times when the planner does, and what is folded away', () => {
    const meeting = todo('m', '<b>9:30</b> Standup', { eventId: 'e' })
    const shut: Block = { id: 't', type: 'toggle', text: 'Later', collapsed: true, children: [todo('x')] }
    expect(weekView(doc({ mon: [meeting] }), now).days[0].items[0].text).toBe('9:30 Standup')
    expect(weekView(doc({ mon: [meeting, shut] }, { hideMeetingTimes: true }), now).days[0].items.map((i) => i.text)).toEqual(['Standup', 'Later'])
  })

  it('stays small enough for one message to the screen', () => {
    const long = Array.from({ length: 2000 }, (_, i) => todo(`i${i}`, 'x'.repeat(5000)))
    expect(weekView(doc({ notes: long }), now).days[6].items).toHaveLength(200)
  })
})
