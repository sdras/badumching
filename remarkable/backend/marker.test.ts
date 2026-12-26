import { afterEach, describe, expect, it, vi } from 'vitest'
import { MarkerDecoder, MarkerSession, POLL, validPaper, type MarkerDevice } from './marker'

const paper = { id: 'pad', left: .1, top: .1, width: .8, height: .8 }
const axes = { x: { min: 0, max: 11180, value: 5590 }, y: { min: 0, max: 15340, value: 7670 } }
const down = [1, 330, 1], up = [1, 330, 0], report = [0, 0, 0]
const events = (...rows: number[][]) => {
  const bytes = Buffer.alloc(rows.length * 24)
  rows.forEach(([type, code, value], i) => {
    bytes.writeUInt16LE(type, i * 24 + 16)
    bytes.writeUInt16LE(code, i * 24 + 18)
    bytes.writeInt32LE(value, i * 24 + 20)
  })
  return bytes
}

describe('Paper Pro Marker', () => {
  afterEach(() => vi.useRealTimers())

  it('keeps lift, taps and eraser distinct across reads and ignores hover', () => {
    const reader = new MarkerDecoder(axes, paper)
    expect(reader.decode(events([1, 320, 1], [3, 24, 14], report))).toEqual([])
    expect(reader.decode(events(down))).toEqual([])
    expect(reader.decode(events(report, [3, 0, 7826], report, report))).toEqual([['pen', 750, 750], ['move', 1125, 750]])
    expect(reader.decode(events([3, 1, 4602], up, report))).toEqual([['move', 1125, 375], ['up']])
    expect(reader.decode(events([1, 321, 1], down, report, up, report))).toEqual([['eraser', 1125, 375], ['up']])
  })

  it('does not draw from the toolbar or bridge strokes across paper edges', () => {
    const reader = new MarkerDecoder(axes, paper)
    expect(reader.decode(events([3, 1, 0], down, report, [3, 1, 7670], report, up, report))).toEqual([])
    expect(reader.decode(events(down, report, [3, 0, 11180], report, [3, 0, 5590], report, up, report)))
      .toEqual([['pen', 750, 750], ['up']])
    expect(() => reader.decode(events([0, 3, 0]))).toThrow()
    expect(validPaper({ ...paper, width: 0 })).toBe(false)
    expect(validPaper({ ...paper, left: .9 })).toBe(false)
  })

  it('only reads during an active editor lease and closes before polling after sleep', () => {
    vi.useFakeTimers()
    const device: MarkerDevice = { ...axes, read: vi.fn(() => null), close: vi.fn() }
    const open = vi.fn(() => device), send = vi.fn()
    const session = new MarkerSession(open, send)
    expect(open).not.toHaveBeenCalled()
    session.listen(paper)
    session.listen(paper)
    expect(open).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith({ id: 'pad', ready: true, events: [] })
    session.stop('stale')
    vi.advanceTimersByTime(POLL)
    expect(device.read).toHaveBeenCalledOnce()
    vi.setSystemTime(Date.now() + 5000)
    vi.advanceTimersByTime(POLL)
    expect(device.read).toHaveBeenCalledOnce()
    expect(device.close).toHaveBeenCalledOnce()
    session.listen(paper)
    session.stop(paper.id)
    expect(device.close).toHaveBeenCalledTimes(2)
  })

  it('falls back to Qt input if the device is unavailable', () => {
    const send = vi.fn()
    const session = new MarkerSession(() => { throw new Error('unavailable') }, send)
    session.listen(paper)
    expect(send).toHaveBeenCalledWith({ id: 'pad', ready: false, events: [] })
  })
})
