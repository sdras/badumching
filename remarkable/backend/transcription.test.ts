import { afterEach, describe, expect, it, vi } from 'vitest'
import { inflateSync } from 'node:zlib'
import { selectionPNG, transcribe } from './transcription'

const box = { x: 100, y: 150, width: 210, height: 90 }
const selection = { box, strokes: [[110, 160, 160, 190, 190, 170], [300, 210]] }
const signal = new AbortController().signal

describe('handwriting selection', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('renders a valid cropped PNG with dots and no pixels from other words', () => {
    const png = selectionPNG(selection)!
    const outside = [[320, 205, 370, 207], [38, 157, 99, 201]]
    expect(selectionPNG({ box, strokes: [...outside, ...selection.strokes] })).toEqual(png)
    expect(selectionPNG({ box, strokes: outside })).toBeNull()
    expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    const w = png.readUInt32BE(16), h = png.readUInt32BE(20)
    expect([w, h]).toEqual([259, 139])
    const pixels = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
    expect(pixels.length).toBe((w + 1) * h)
    expect(pixels[(24 + 60) * (w + 1) + 1 + 24 + 200]).toBe(0)
    expect(pixels[1]).toBe(255)
  })

  it('does not contact Claude without a key or for blank and invalid selections', async () => {
    const call = vi.fn()
    vi.stubGlobal('fetch', call)
    await transcribe(selection, null, signal)
    await transcribe({ box, strokes: [[50, 50]] }, 'test', signal)
    await transcribe({ box: { ...box, x: -1 }, strokes: [[110, 175]] }, 'test', signal)
    await transcribe({ box, strokes: [[1]] }, 'test', signal)
    expect(call).not.toHaveBeenCalled()
  })

  it('sends only the crop once, returning plain text for review', async () => {
    const call = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ content: [{ type: 'text', text: 'First & second\n<Third>' }], stop_reason: 'end_turn' }))
    vi.stubGlobal('fetch', call)
    const extra = { ...selection, strokes: [...selection.strokes, [1250, 1433]], text: 'Private draft' }
    expect(await transcribe(extra, 'test', signal)).toEqual({ text: 'First & second\n<Third>' })
    expect(call).toHaveBeenCalledOnce()
    const [url, options] = call.mock.calls[0]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect(options.redirect).toBe('error')
    const body = String(options.body)
    expect(body).not.toContain(extra.text)
    expect(JSON.parse(body).messages[0].content[0].source.data).toBe(selectionPNG(selection)!.toString('base64'))
  })

  it('rejects partial output and does not retry failures', async () => {
    const call = vi.fn().mockResolvedValueOnce(Response.json({ content: [{ type: 'text', text: 'partial' }], stop_reason: 'max_tokens' }))
      .mockResolvedValueOnce(new Response('private info', { status: 401 }))
    vi.stubGlobal('fetch', call)
    expect((await transcribe(selection, 'test', signal)).error).toBeTruthy()
    expect((await transcribe(selection, 'test', signal)).error).not.toContain('private info')
    expect(call).toHaveBeenCalledTimes(2)
  })
})
