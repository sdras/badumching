// Read only the root text of a v6 .rm scene. Format reference: https://github.com/ricklupton/rmscene
// No rendering, OCR or writes. Skip the scene tree, drawing layers, styles and geometry.
const header = Buffer.from('reMarkable .lines file, version=6          ')
const limit = 65_536 // includes deleted characters and formatting markers
const utf8 = new TextDecoder('utf-8', { fatal: true })

function invalid(): never {
  throw new Error('Unreadable notebook page')
}

class Reader {
  private readonly bytes: Buffer
  private at = 0
  constructor(bytes: Buffer) {
    this.bytes = bytes
  }

  get remaining() { return this.bytes.length - this.at }

  take(n: number) {
    if (n > this.remaining) invalid()
    this.at += n
    return this.bytes.subarray(this.at - n, this.at)
  }

  byte() { return this.bytes.readUInt8(this.at++) }
  uint() { return this.take(4).readUInt32LE() }

  variable() {
    let value = 0
    for (let scale = 1; scale < 2 ** 49; scale *= 128) {
      const byte = this.byte()
      value += (byte & 127) * scale
      if (byte < 128) return value
    }
    return invalid()
  }

  expect(tag: number) {
    if (this.byte() !== tag) invalid()
  }

  block(index: number) {
    this.expect(index * 16 + 12)
    return new Reader(this.take(this.uint()))
  }

  id(index: number) {
    this.expect(index * 16 + 15)
    return { author: this.byte(), clock: this.variable() }
  }
}

type Id = { author: number; clock: number }
const key = (id: Id) => id.author + '/' + id.clock
type Character = Id & { value: string; left: string; right: string; pending: number; after: Character[] }

// Runs are stored in edit order. The links order the individual characters, including
// invisible anchors for deletions and formatting. Concurrent inserts prefer later authors.
function inReadingOrder(chars: Map<string, Character>) {
  function before(a?: Character, b?: Character) {
    if (a && b) {
      a.after.push(b)
      ++b.pending
    }
  }
  for (const char of chars.values()) {
    before(chars.get(char.left), char)
    before(char, chars.get(char.right))
  }
  const ready = [...chars.values()].filter(c => !c.pending)
  const order = (a: Id, b: Id) => a.author - b.author || b.clock - a.clock
  ready.sort(order)
  let seen = 0
  let text = ''
  while (ready.length) {
    const char = ready.pop()!
    ++seen
    text += char.value
    for (const next of char.after) {
      if (--next.pending) continue
      let i = ready.length
      while (i && order(next, ready[i - 1]) < 0) --i
      ready.splice(i, 0, next)
    }
  }
  if (seen !== chars.size) invalid()
  return text
}

function rootText(root: Reader) {
  if (key(root.id(1)) !== '0/0') invalid()
  const items = root.block(2).block(1).block(1)
  const count = items.variable()
  if (count > limit) invalid()
  const chars = new Map<string, Character>()
  for (let n = 0; n < count; ++n) {
    const run = items.block(0)
    const { author, clock } = run.id(2)
    const left = key(run.id(3))
    const right = key(run.id(4))
    run.expect(0x54)
    const deleted = run.uint()
    let values: string[] = []
    let format = false
    if (run.remaining) {
      const str = run.block(6)
      const size = str.variable()
      str.expect(1)
      if (size > 4 * limit || (deleted && size)) invalid()
      values = Array.from(utf8.decode(str.take(size)))
      format = str.remaining > 0 && size === 0
    }
    const length = deleted || values.length || Number(format)
    if (length + chars.size > limit) invalid()
    for (let i = 0; i < length; ++i) {
      const id = { author, clock: clock + i }
      const name = key(id)
      if (chars.has(name) || name === '0/0') invalid()
      chars.set(name, {
        ...id, value: values[i] ?? '', pending: 0, after: [],
        left: i ? key({ author, clock: id.clock - 1 }) : left,
        right: i + 1 < length ? key({ author, clock: id.clock + 1 }) : right,
      })
    }
  }
  return inReadingOrder(chars)
}

export function notebookText(bytes: Buffer) {
  const file = new Reader(bytes)
  if (!file.take(header.length).equals(header)) invalid()
  let text: string | undefined
  while (file.remaining) {
    const size = file.uint()
    file.take(3) // flags and version range
    const type = file.byte()
    const payload = file.take(size)
    if (type !== 7) continue
    if (text !== undefined) invalid()
    text = rootText(new Reader(payload))
  }
  return (text ?? '').replace(/\r\n?/g, '\n').trim()
}
