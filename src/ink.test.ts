import { describe, expect, it } from 'vitest'
import { INK, appendTranscript, inkDrawing, validStrokes } from './ink'

describe('Social handwriting', () => {
  it('keeps disconnected lines and dots separate, trimming blank space only in the preview', () => {
    const strokes = [[10, 250, 70, 180], [84, 155]]
    const drawing = inkDrawing({ id: 'a', strokes })
    expect(drawing?.path).toBe('M10 250 70 180M84 155l0 0')
    expect(drawing!.top).toBeLessThan(155)
    expect(drawing!.top + drawing!.height).toBeGreaterThan(250)
    expect(strokes).toEqual([[10, 250, 70, 180], [84, 155]])
    expect(inkDrawing({ id: 'b', strokes: [] })).toBeNull()
  })

  it('allows an explicit clear and rejects malformed or oversized pages without clipping', () => {
    expect(validStrokes([])).toBe(true)
    expect(validStrokes([[0, 0, INK.size, INK.size]])).toBe(true)
    for (const bad of [null, {}, 'x', [null], [[]], [[0]], [[0, -1]], [[0, 0.1]], [[NaN, 1]], [[2, INK.size + 1]],
      [[0, '0']], Array(INK.maxStrokes + 1).fill([0, 0]), [Array(INK.maxPoints * 2 + 2).fill(1)]]) {
      expect(validStrokes(bad)).toBe(false)
    }
  })

  it('appends reviewed words as literal text and preserves rich text and paragraphs', () => {
    expect(appendTranscript('', ' One\r\n\r\nTwo ')).toBe('One<br><br>Two')
    expect(appendTranscript('<b>Intro</b>', 'Q&A\n<img src=x>')).toBe('<b>Intro</b><br><br>Q&amp;A<br>&lt;img src=x&gt;')
    expect(appendTranscript('Intro', '  ')).toBe('Intro')
  })
})
