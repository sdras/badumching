// One square page, independent of screen resolution. Keep even a full page plus
// post text within one AppLoad socket message. Each stroke is [x, y, x, y, …].
export const INK = { size: 1500, width: 5, maxPoints: 12_000, maxStrokes: 1200 }

export interface Ink {
  /** A new revision on each edit, so a stale sheet can't overwrite newer ink. */
  id: string
  strokes: number[][]
}

export function validStrokes(value: unknown): value is number[][] {
  if (!Array.isArray(value) || value.length > INK.maxStrokes) return false
  let points = 0
  for (const stroke of value) {
    if (!Array.isArray(stroke) || !stroke.length || stroke.length % 2) return false
    points += stroke.length / 2
    if (points > INK.maxPoints) return false
    for (const n of stroke) if (!Number.isInteger(n) || n < 0 || n > INK.size) return false
  }
  return true
}

// Represent the same paths in SVG for display and Path2D for a transcription image.
// A repeated point gives a single tap a round cap in both renderers.
export function inkDrawing(ink: Ink) {
  if (!validStrokes(ink.strokes) || !ink.strokes.length) return null
  let top = INK.size
  let bottom = 0
  const path = ink.strokes.map((line) => {
    for (let i = 1; i < line.length; i += 2) {
      top = Math.min(top, line[i])
      bottom = Math.max(bottom, line[i])
    }
    return 'M' + line.join(' ') + (line.length === 2 ? 'l0 0' : '')
  }).join('')
  // Trim unused lines for display only, keeping margin for the pen at the edges.
  return { path, top: top - 48, height: bottom - top + 96 }
}

/** A reviewed transcription is literal text. Keep any existing rich text intact. */
export function appendTranscript(html: string, text: string) {
  const escaped = text.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r\n?|\n/g, '<br>')
  return escaped && html ? html + '<br><br>' + escaped : html + escaped
}
