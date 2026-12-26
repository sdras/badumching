import { INK } from '../../src/ink'

// The editor supplies its visible paper rectangle as fractions of the screen.
export interface Paper { id: string; left: number; top: number; width: number; height: number }
export type StrokeEvent = ['pen' | 'eraser' | 'move', number, number] | ['up']
export type MarkerPacket = { id: string; ready: boolean; events: StrokeEvent[] }
export interface Axis { value: number; min: number; max: number }
export interface MarkerDevice {
  x: Axis
  y: Axis
  read(): Buffer | null
  close(): void
}

export function validPaper(p: Paper) {
  return typeof p.id === 'string' && !!p.id && [p.left, p.top, p.width, p.height].every(Number.isFinite) &&
    p.left >= 0 && p.top >= 0 && p.width > 0 && p.height > 0 &&
    p.left + p.width <= 1.001 && p.top + p.height <= 1.001
}

// Linux input_event on 64-bit Paper Pro. Axis values persist between reports.
// Only forward actual pen contact that started on this editor's paper.
export class MarkerDecoder {
  private x: number
  private y: number
  private down = false
  private eraser = false
  private drawing = false
  private start = false
  private lastX = -1
  private lastY = -1
  private readonly device: Pick<MarkerDevice, 'x' | 'y'>
  private readonly paper: Paper

  constructor(device: Pick<MarkerDevice, 'x' | 'y'>, paper: Paper) {
    this.device = device
    this.paper = paper
    this.x = device.x.value
    this.y = device.y.value
  }

  decode(bytes: Buffer): StrokeEvent[] {
    const out: StrokeEvent[] = []
    const { x, y } = this.device
    const p = this.paper
    for (let i = 0; i + 24 <= bytes.length; i += 24) {
      const type = bytes.readUInt16LE(i + 16)
      const code = bytes.readUInt16LE(i + 18)
      const value = bytes.readInt32LE(i + 20)
      if (type === 3) { // EV_ABS
        if (code === 0) this.x = value
        if (code === 1) this.y = value
      } else if (type === 1) { // EV_KEY
        if (code === 321) this.eraser = value === 1 // BTN_TOOL_RUBBER
        if (code === 330) { // BTN_TOUCH
          this.start = value === 1 && !this.down
          this.down = value === 1
        }
      } else if (type === 0 && code === 3) {
        // SYN_DROPPED: the reader must reopen and query fresh axis state.
        throw new Error('Marker reports dropped')
      } else if (type === 0 && code === 0) { // SYN_REPORT
        if (!this.drawing && !this.start) continue
        const px = ((this.x - x.min) / (x.max - x.min) - p.left) / p.width
        const py = ((this.y - y.min) / (y.max - y.min) - p.top) / p.height
        const inside = px >= 0 && px <= 1 && py >= 0 && py <= 1
        const sx = Math.round(px * INK.size), sy = Math.round(py * INK.size)
        if (inside && this.start && this.down) {
          this.drawing = true
          out.push([this.eraser ? 'eraser' : 'pen', sx, sy])
          this.lastX = sx
          this.lastY = sy
        } else if (inside && this.drawing && (sx !== this.lastX || sy !== this.lastY)) {
          out.push(['move', sx, sy])
          this.lastX = sx
          this.lastY = sy
        }
        if (this.drawing && (!this.down || !inside)) {
          out.push(['up'])
          this.drawing = false
        }
        this.start = false
      }
    }
    return out
  }
}

// The UI renews its request only while a writable ink pad is visible. A stalled
// or sleeping frontend cannot leave a reader running or replay old samples.
export const POLL = 4

export class MarkerSession {
  private stream?: { paper: Paper; device: MarkerDevice; decoder: MarkerDecoder; expires: number }
  private timer?: ReturnType<typeof setInterval>
  private readonly open: () => MarkerDevice
  private readonly send: (packet: MarkerPacket) => void

  constructor(open: () => MarkerDevice, send: (packet: MarkerPacket) => void) {
    this.open = open
    this.send = send
  }

  listen(paper: Paper) {
    if (!validPaper(paper)) return this.stop()
    const current = this.stream
    if (current && current.expires > Date.now() && current.paper.id === paper.id &&
        current.paper.width === paper.width && current.paper.height === paper.height &&
        current.paper.left === paper.left && current.paper.top === paper.top) {
      current.expires = Date.now() + 2500
      return
    }
    this.stop()
    try {
      const device = this.open()
      this.stream = { paper, device, decoder: new MarkerDecoder(device, paper), expires: Date.now() + 2500 }
      // Each tick is one non-blocking read. A short interval keeps the ink close to the tip.
      this.timer = setInterval(() => this.poll(), POLL)
      this.send({ id: paper.id, ready: true, events: [] })
    } catch {
      this.stop()
      this.send({ id: paper.id, ready: false, events: [] })
    }
  }

  private poll() {
    const s = this.stream
    if (!s) return
    try {
      if (Date.now() >= s.expires) return this.stop()
      const bytes = s.device.read()
      if (!bytes) return
      const events = s.decoder.decode(bytes)
      if (events.length) this.send({ id: s.paper.id, ready: true, events })
    } catch {
      this.stop()
      this.send({ id: s.paper.id, ready: false, events: [] })
    }
  }

  stop(id?: string) {
    if (!this.stream || (id && id !== this.stream.paper.id)) return
    clearInterval(this.timer)
    this.stream.device.close()
    this.stream = undefined
  }
}
