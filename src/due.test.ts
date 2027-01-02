import { describe, expect, it } from 'vitest'
import { daysUntilDue, dueOnPages, formatDue, isOverdue, parseDue, upcomingDue, waitingItems, withDue } from './due'
import { defaultData } from './store'
import type { Block } from './types'

describe('due', () => {
  it('reads a date, or a date with a time', () => {
    expect(parseDue('2027-01-12')).toBe('2027-01-12')
    expect(parseDue('2027-01-12T9:05')).toBe('2027-01-12T09:05')
    expect(parseDue('2027-01-12 14:30')).toBe('2027-01-12T14:30')
    expect(parseDue('2027-02-30')).toBeUndefined()
    expect(parseDue('2027-01-12T25:00')).toBeUndefined()
    expect(parseDue('12 Jan')).toBeUndefined()
  })

  it('is overdue once the day, or the time, has passed', () => {
    const now = new Date(2027, 0, 12, 10, 0)
    expect(isOverdue('2027-01-12', now)).toBe(false)
    expect(isOverdue('2027-01-11', now)).toBe(true)
    expect(isOverdue('2027-01-12T09:30', now)).toBe(true)
    expect(isOverdue('2027-01-12T10:30', now)).toBe(false)
  })

  it('shows the time when there is one, and edits day and time apart', () => {
    expect(formatDue('2027-01-12T09:30')).toMatch(/09:30$/)
    expect(formatDue('2027-01-12')).not.toMatch(/:/)
    expect(withDue('2027-01-12', '09:30')).toBe('2027-01-12T09:30')
    expect(withDue('2027-01-12', '')).toBe('2027-01-12')
    expect(withDue('', '09:30')).toBeUndefined()
  })

  it('lists open page to-dos due on a day, nested ones too, timed first', () => {
    const lists = [{ id: 'g', items: [{ id: 'goal', type: 'goal', text: 'G', children: [
      { id: 'a', type: 'todo', text: 'late', due: '2027-01-12T18:00' },
      { id: 'b', type: 'todo', text: 'early', due: '2027-01-12T09:00' },
      { id: 'c', type: 'todo', text: 'dayonly', due: '2027-01-12' },
      { id: 'd', type: 'todo', text: 'done', due: '2027-01-12', done: true },
      { id: 'e', type: 'todo', text: 'other', due: '2027-01-13' },
    ] }] }] as unknown as Parameters<typeof dueOnPages>[0]
    expect(dueOnPages(lists, '2027-01-12').map((x) => [x.block.id, x.parentId])).toEqual([['b', 'goal'], ['a', 'goal'], ['c', 'goal']])
  })
})

describe('plannedFromDue', () => {
  it('plans a timed step for its time only on its own day, and keeps a time already set', async () => {
    const { plannedFromDue } = await import('./store')
    const step = { id: 's', type: 'todo', text: 'Exam', due: '2027-01-12T09:30' } as import('./types').Block
    // Week of Monday 2027-01-11: Tuesday is the 12th.
    expect(plannedFromDue(step, '2027-01-11', 'tue').at).toBe('09:30')
    expect(plannedFromDue(step, '2027-01-11', 'mon').at).toBeUndefined()
    expect(plannedFromDue({ ...step, at: '08:00' }, '2027-01-11', 'tue').at).toBe('08:00')
    expect(plannedFromDue({ ...step, due: '2027-01-12' }, '2027-01-11', 'tue').at).toBeUndefined()
  })
})

describe('upcomingDue and waitingItems', () => {
  it('collects overdue and upcoming items within window, deduplicated and soonest first', () => {
    const data = defaultData()
    data.week.start = '2027-01-04'
    data.week.days.thu = [{ id: 'w1', type: 'todo', text: 'On week', due: '2027-01-07' } as Block]
    data.lists.push({
      id: 'g',
      name: 'Goals',
      kind: 'doc',
      goals: true,
      items: [
        { id: 'late', type: 'todo', text: 'Late', due: '2027-01-03' } as Block,
        { id: 'soon', type: 'todo', text: 'Soon', due: '2027-01-10' } as Block,
        { id: 'far', type: 'todo', text: 'Far', due: '2027-03-01' } as Block,
        { id: 'done', type: 'todo', text: 'Done', due: '2027-01-06', done: true } as Block,
      ],
    })
    expect(daysUntilDue('2027-01-10', '2027-01-05')).toBe(5)
    const items = upcomingDue(data, '2027-01-05', 30)
    expect(items.map((x) => [x.block.id, x.daysLeft, x.onWeek])).toEqual([
      ['late', -2, false],
      ['w1', 2, true],
      ['soon', 5, false],
    ])
  })

  it('lists open waitingOn items sorted by earliest follow-up', () => {
    const data = defaultData()
    data.week.days.notes = [
      { id: 'a', type: 'todo', text: 'No date', waitingOn: 'Alex' } as Block,
      { id: 'b', type: 'todo', text: 'Soon follow', waitingOn: 'Dr. M', followUp: '2027-01-08' } as Block,
      { id: 'c', type: 'todo', text: 'Done wait', waitingOn: 'Sam', done: true } as Block,
    ]
    const w = waitingItems(data, '2027-01-05')
    expect(w.map((x) => [x.block.id, x.daysToFollowUp])).toEqual([
      ['b', 3],
      ['a', undefined],
    ])
  })
})
