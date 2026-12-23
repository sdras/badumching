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
})
