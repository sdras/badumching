/**
 * AppLoad's backend protocol: a SOCK_SEQPACKET unix socket whose path arrives as argv[1]. Each message
 * is two packets, an 8-byte header (int32 type, int32 length) and then the UTF-8 body. Bun has no
 * SEQPACKET sockets, so this calls libc.
 */
import { dlopen, ptr } from 'bun:ffi'

export const TERMINATE = -1
export const FRONTEND_CONNECTED = -2

const AF_UNIX = 1
const SOCK_SEQPACKET = 5
const MSG_DONTWAIT = 0x40
const MSG_NOSIGNAL = 0x4000
const MAX_MESSAGE = 10 * 1024 * 1024
/** How often to look for a tap. Only runs while the app is open. */
const POLL = 40

const libc = dlopen('libc.so.6', {
  socket: { args: ['i32', 'i32', 'i32'], returns: 'i32' },
  connect: { args: ['i32', 'ptr', 'u32'], returns: 'i32' },
  recv: { args: ['i32', 'ptr', 'u64', 'i32'], returns: 'i64' },
  send: { args: ['i32', 'ptr', 'u64', 'i32'], returns: 'i64' },
}).symbols

export class AppLoadSocket {
  private readonly fd: number
  private timer: ReturnType<typeof setInterval> | undefined

  constructor(path: string) {
    const name = Buffer.from(path)
    if (name.length > 107) throw new Error('AppLoad socket path is too long')
    const addr = Buffer.alloc(110)
    addr.writeUInt16LE(AF_UNIX, 0)
    name.copy(addr, 2)
    this.fd = libc.socket(AF_UNIX, SOCK_SEQPACKET, 0)
    if (this.fd < 0 || libc.connect(this.fd, ptr(addr), addr.length) !== 0) throw new Error(`Could not connect to AppLoad at ${path}`)
  }

  /** Deliver messages until AppLoad goes away, then `closed` once. */
  listen(message: (type: number, body: string) => void, closed: () => void) {
    const header = Buffer.alloc(8)
    this.timer = setInterval(() => {
      for (;;) {
        const got = Number(libc.recv(this.fd, ptr(header), 8, MSG_DONTWAIT))
        if (got < 0) return
        const length = got === 8 ? header.readInt32LE(4) : -1
        if (length < 0 || length > MAX_MESSAGE) return this.close(closed)
        // The body is its own packet, sent even when it is empty.
        const body = Buffer.alloc(Math.max(length, 1))
        const read = Number(libc.recv(this.fd, ptr(body), length, 0))
        if (read < length) return this.close(closed)
        const type = header.readInt32LE(0)
        if (type === TERMINATE) return this.close(closed)
        message(type, body.toString('utf8', 0, length))
      }
    }, POLL)
  }

  /** `body` must not be empty: AppLoad doesn't read a body packet for a zero-length message. */
  send(type: number, body: string) {
    const bytes = Buffer.from(body)
    const header = Buffer.alloc(8)
    header.writeInt32LE(type, 0)
    header.writeInt32LE(bytes.length, 4)
    if (Number(libc.send(this.fd, ptr(header), 8, MSG_NOSIGNAL)) !== 8) return
    if (Number(libc.send(this.fd, ptr(bytes), bytes.length, MSG_NOSIGNAL)) !== bytes.length) console.error(`badumching: could not send ${bytes.length} bytes`)
  }

  private close(closed: () => void) {
    clearInterval(this.timer)
    closed()
  }
}
