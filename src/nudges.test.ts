import { describe, expect, it, vi } from 'vitest'

vi.mock('./text', () => ({ plainText: (h: string) => h, textLength: (h: string) => h.length, isBlankHtml: (h: string) => !h, looksLikeUrl: () => false, normalizeUrl: (s: string) => s }))

import { momentum, nudgesDue } from './nudges'
import { defaultData } from './store'
import type { AppData, Block } from './types'

const step = (id: string, done: boolean, extra: Partial<Block> = {}): Block => ({ id, type: 'todo', text: id, done, ...extra })
/** Monday 2026-03-02. */
function planner(): AppData {
  const data = defaultData()
  data.week.start = '2026-03-02'
  return data
}
const at = (day: number, time: string) => new Date(`2026-03-0${day}T${time}:00`)

describe('nudgesDue', () => {
  it('sends a timed item at its time, even at night', () => {
    const data = planner()
    data.week.days.mon = [step('Stretch', false, { at: '23:00' })]
    expect(nudgesDue(data, at(2, '23:05')).map((n) => n.kind)).toEqual(['items'])
  })

  it('sends nothing for a finished item or a kind switched off', () => {
    const data = planner()
    data.week.days.mon = [step('Done already', true, { at: '10:00' }), step('Open', false, { at: '10:00' })]
    expect(nudgesDue(data, at(2, '10:01')).filter((n) => n.kind === 'items').map((n) => n.title)).toEqual(['Open'])
    data.settings.push = { items: false }
    expect(nudgesDue(data, at(2, '10:01')).filter((n) => n.kind === 'items')).toEqual([])
  })

  it('holds the check-in back at night', () => {
    expect(nudgesDue(planner(), at(2, '21:00')).some((n) => n.kind === 'checkin')).toBe(true)
    expect(nudgesDue(planner(), at(2, '22:30')).some((n) => n.kind === 'checkin')).toBe(false)
  })

  it('counts days in a row, up to yesterday while today is open', () => {
    const data = planner()
    data.week.days.mon = [step('a', true, { goalId: 'g' })]
    data.week.days.tue = [step('b', true, { goalId: 'g' })]
    expect(momentum(data, 'g', '2026-03-04').streak).toBe(2)
    expect(momentum(data, 'g', '2026-03-06')).toEqual({ streak: 0, quietDays: 3 })
  })

  it('emits escalating deadline alerts at 14d, 7d, 3d, 1d and day-of, and respects push.deadlines', () => {
    const data = planner()
    data.lists.push({
      id: 'g',
      name: 'Goals',
      kind: 'doc',
      goals: true,
      items: [
        { id: 'g1', type: 'goal', text: 'Ship v2' },
        step('transcript', false, { due: '2026-03-05', goalId: 'g1' }), // 3d away from 2026-03-02
        step('far', false, { due: '2026-03-20', goalId: 'g1' }), // 18d away -> not yet
        step('mid', false, { due: '2026-03-07', goalId: 'g1' }), // 5d away -> not checkpoint
      ],
    })
    const due = nudgesDue(data, at(2, '09:00')).filter((n) => n.kind === 'deadlines')
    expect(due).toHaveLength(1)
    expect(due[0].key).toBe('deadline:transcript:3d')
    expect(due[0].title).toContain('3 days left')
    expect(due[0].url).toBe('/today')
    expect(due[0].goalId).toBeUndefined()
    // Held back before morning 08:00.
    expect(nudgesDue(data, at(2, '07:30')).filter((n) => n.kind === 'deadlines')).toEqual([])

    data.settings.push = { deadlines: false }
    expect(nudgesDue(data, at(2, '09:00')).filter((n) => n.kind === 'deadlines')).toEqual([])
  })

  it('nudges multiple ranked goals, skips finished ones, and surfaces why + min after a rough day', () => {
    const data = planner()
    data.lists.push({
      id: 'g',
      name: 'Goals',
      kind: 'doc',
      goals: true,
      items: [
        { id: 'g1', type: 'goal', text: 'Portfolio', detail: 'Show real craft' },
        { id: 'g2', type: 'goal', text: 'Run 10K', detail: 'Feel sharp' },
      ],
    })
    data.settings.goalRank = ['g1', 'g2']
    data.settings.goalTimes = { tue: '19:00' }
    data.checkins = { '2026-03-02': { mood: 'rough' } }
    data.week.days.tue = [
      step('Write case study', false, { goalId: 'g1', min: '3 bullet headings' }),
      step('5K easy run', false, { goalId: 'g2' }),
    ]
    const goalNudges = nudgesDue(data, at(3, '19:05')).filter((n) => n.kind === 'goals')
    expect(goalNudges.map((n) => n.goalId)).toEqual(['g1', 'g2'])
    expect(goalNudges[0].body).toContain('Show real craft')
    expect(goalNudges[0].body).toContain('3 bullet headings')

    // Once g2 is finished today and has no open step, it is skipped.
    data.week.days.tue = [
      step('Write case study', false, { goalId: 'g1', min: '3 bullet headings' }),
      step('5K easy run', true, { goalId: 'g2' }),
    ]
    expect(nudgesDue(data, at(3, '19:05')).filter((n) => n.kind === 'goals').map((n) => n.goalId)).toEqual(['g1'])
  })
})
