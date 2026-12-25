/**
 * Voice notes, text only: the microphone is recorded, sent to Gemini once to be written down, and
 * what comes back becomes items. No audio is kept anywhere.
 */

/** A fast general model that takes audio; the prompt asks it for the transcript. */
export const NOTE_MODEL = 'gemini-helium'
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions'

/** Speech needs no more than this, and it keeps a note small: about 1.9 MB a minute as WAV. */
const RATE = 16000
/** A note stops itself here (seconds): five minutes is ~13 MB once encoded, under the 20 MB a request may carry. */
export const MAX_SECONDS = 300

const PROMPT =
  'This is a voice note spoken into a planner. Write down what was said, in the language it was said in. ' +
  'Leave out filler words and false starts, but add nothing and do not answer or act on it. ' +
  'Put each separate thought or task on its own line, with no bullets, numbering, quotes or headings. ' +
  'If nothing intelligible was said, reply with an empty message.'

/** Mono 16-bit PCM samples as a WAV file. */
export function wavFile(chunks: Float32Array[], rate = RATE): ArrayBuffer {
  const samples = chunks.reduce((n, c) => n + c.length, 0)
  const buf = new ArrayBuffer(44 + samples * 2)
  const view = new DataView(buf)
  const ascii = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i))
  }
  ascii(0, 'RIFF')
  view.setUint32(4, 36 + samples * 2, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true) // bytes a second
  view.setUint16(32, 2, true) // bytes a sample frame
  view.setUint16(34, 16, true) // bits a sample
  ascii(36, 'data')
  view.setUint32(40, samples * 2, true)
  let at = 44
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++, at += 2) {
      const s = Math.max(-1, Math.min(1, chunk[i]))
      view.setInt16(at, s < 0 ? s * 0x8000 : s * 0x7fff, true)
    }
  }
  return buf
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * The model's words out of an Interactions response: the text blocks of its `model_output` steps.
 * Thought and tool steps are skipped. `output_text` and an `outputs` list are read too, in case the
 * service hands the answer over that way.
 */
export function readTranscript(json: unknown): string {
  if (!isRec(json)) return ''
  if (typeof json.output_text === 'string') return json.output_text
  const texts = (content: unknown): string[] =>
    Array.isArray(content)
      ? content.flatMap((c) => (isRec(c) && typeof c.text === 'string' && (c.type === undefined || c.type === 'text') ? [c.text] : []))
      : []
  const steps = Array.isArray(json.steps) ? json.steps : []
  const said = steps.flatMap((s) => (isRec(s) && s.type === 'model_output' ? texts(s.content) : []))
  if (said.length) return said.join('\n')
  return texts(json.outputs).join('\n')
}

/** What the service said went wrong. Its error object sometimes arrives wrapped in a one-item list. */
export function errorMessage(json: unknown): string | undefined {
  const body = Array.isArray(json) ? json[0] : json
  const message = isRec(body) && isRec(body.error) ? body.error.message : undefined
  return typeof message === 'string' && message ? message : undefined
}

/** A transcript as the lines to add: one for each line of it, without any list marker the model put in anyway. */
export function noteLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
}

/** A spoken line as the HTML an item's text holds. */
export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export interface Recording {
  /** Stop and hand over what was recorded. */
  stop(): { wav: ArrayBuffer; seconds: number }
  /** Stop and throw the recording away. */
  cancel(): void
  /** How long it has been going (seconds). */
  seconds(): number
}

/**
 * Start recording the microphone; rejects when the browser or the user says no. `onLimit` is
 * called once when the note reaches MAX_SECONDS, for the caller to stop it.
 */
export async function startRecording(onLimit: () => void): Promise<Recording> {
  const mic = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  })
  // A 16 kHz context makes the browser resample the microphone for us.
  const ctx = new AudioContext({ sampleRate: RATE })
  const source = ctx.createMediaStreamSource(mic)
  const processor = ctx.createScriptProcessor(4096, 1, 1)
  const chunks: Float32Array[] = []
  let samples = 0
  let ended = false
  let warned = false
  processor.onaudioprocess = (e) => {
    if (ended) return
    const data = e.inputBuffer.getChannelData(0)
    chunks.push(new Float32Array(data))
    samples += data.length
    if (!warned && samples >= MAX_SECONDS * ctx.sampleRate) {
      warned = true
      onLimit()
    }
  }
  source.connect(processor)
  // A script processor only runs while it is wired to the output; it writes nothing, so nothing is heard.
  processor.connect(ctx.destination)

  const end = () => {
    if (ended) return
    ended = true
    processor.disconnect()
    source.disconnect()
    mic.getTracks().forEach((t) => t.stop())
    void ctx.close().catch(() => {})
  }
  return {
    stop() {
      const rate = ctx.sampleRate
      end()
      return { wav: wavFile(chunks, rate), seconds: samples / rate }
    },
    cancel: end,
    seconds: () => samples / ctx.sampleRate,
  }
}

/** Send a recording to Gemini and get back the lines it heard; throws with the service's own words when it fails. */
export async function transcribe(key: string, wav: ArrayBuffer, signal?: AbortSignal): Promise<string[]> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    signal,
    // Only these two headers: the service refuses a browser's preflight when `Api-Revision` is asked for
    // (403, checked 2026-12-25), so a call carrying it never leaves the page.
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      model: NOTE_MODEL,
      // Nothing about a voice note needs to stay on the service once it is written down.
      store: false,
      input: [
        { type: 'text', text: PROMPT },
        { type: 'audio', data: toBase64(wav), mime_type: 'audio/wav' },
      ],
    }),
  })
  const json: unknown = await res.json().catch(() => null)
  if (!res.ok) throw new Error(errorMessage(json) ?? `The transcription service answered ${res.status}.`)
  return noteLines(readTranscript(json))
}
