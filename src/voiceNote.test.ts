import { describe, expect, it } from 'vitest'
import { errorMessage, noteLines, readTranscript, wavFile } from './voiceNote'

describe('voice notes', () => {
  it('writes a valid mono 16-bit WAV', () => {
    const wav = wavFile([new Float32Array([0, 1, -1]), new Float32Array([0.5])], 16000)
    const view = new DataView(wav)
    const tag = (at: number) => String.fromCharCode(...new Uint8Array(wav, at, 4))
    expect(wav.byteLength).toBe(44 + 4 * 2)
    expect([tag(0), tag(8), tag(12), tag(36)]).toEqual(['RIFF', 'WAVE', 'fmt ', 'data'])
    expect(view.getUint32(4, true)).toBe(36 + 8)
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint32(40, true)).toBe(8)
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true)]).toEqual([0, 32767, -32768])
  })

  it('reads the model output steps and skips thoughts and tool calls', () => {
    const json = {
      id: 'i1',
      steps: [
        { type: 'thought', content: [{ type: 'text', text: 'thinking' }] },
        { type: 'function_call', name: 'x' },
        { type: 'model_output', content: [{ type: 'text', text: 'Call the dentist' }, { type: 'text', text: 'Buy milk' }] },
      ],
    }
    expect(readTranscript(json)).toBe('Call the dentist\nBuy milk')
  })

  it('falls back to output_text or outputs, and to nothing', () => {
    expect(readTranscript({ output_text: 'One\nTwo' })).toBe('One\nTwo')
    expect(readTranscript({ outputs: [{ type: 'text', text: 'Three' }] })).toBe('Three')
    expect(readTranscript({ steps: [] })).toBe('')
    expect(readTranscript(null)).toBe('')
  })

  it('reads the service error, bare or wrapped in a list', () => {
    const error = { error: { code: 403, message: 'Permission denied on the service.', status: 'PERMISSION_DENIED' } }
    expect(errorMessage(error)).toBe('Permission denied on the service.')
    expect(errorMessage([error])).toBe('Permission denied on the service.')
    expect(errorMessage(null)).toBeUndefined()
    expect(errorMessage({ steps: [] })).toBeUndefined()
  })

  it('turns a transcript into lines, dropping list markers and blanks', () => {
    expect(noteLines('- Call the dentist\n\n2. Buy milk\n  • Email Sam  \nPlain line')).toEqual([
      'Call the dentist',
      'Buy milk',
      'Email Sam',
      'Plain line',
    ])
    expect(noteLines('  \n')).toEqual([])
  })
})
