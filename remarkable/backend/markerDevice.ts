import { closeSync, constants, openSync, readFileSync, readdirSync } from 'node:fs'
import { dlopen, ptr } from 'bun:ffi'
import type { MarkerDevice } from './marker'

// Restrict the reader to the Paper Pro's named pen digitizer. Never grab the
// device: Qt and the normal notebook interface keep receiving their events.
const input = '/sys/class/input'
const name = 'Elan marker input'
let io: ReturnType<typeof loadIO> | undefined
function loadIO() {
  return dlopen('libc.so.6', {
    ioctl: { args: ['i32', 'u32', 'ptr'], returns: 'i32' },
    read: { args: ['i32', 'ptr', 'u64'], returns: 'i64' },
  }).symbols
}

export function openMarker(): MarkerDevice {
  const event = readdirSync(input).find(e => /^event\d+$/.test(e) &&
    readFileSync(input + '/' + e + '/device/name', 'utf8').trim() === name)
  if (!event) throw new Error('Marker unavailable')
  const lib = io ??= loadIO()
  const fd = openSync('/dev/input/' + event, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
  try {
    // EVIOCGABS returns the current value and the digitizer's actual limits.
    const axis = (code: number) => {
      const info = Buffer.alloc(24)
      if (lib.ioctl(fd, 0x80184540 + code, ptr(info)) !== 0) throw new Error('No Marker axes')
      const min = info.readInt32LE(4), max = info.readInt32LE(8)
      if (max <= min) throw new Error('Invalid Marker range')
      return { value: info.readInt32LE(0), min, max }
    }
    const buffer = Buffer.alloc(24 * 192)
    return {
      x: axis(0), y: axis(1),
      read() {
        const n = Number(lib.read(fd, ptr(buffer), buffer.length))
        if (n === 0) throw new Error('Marker disconnected')
        return n > 0 ? buffer.subarray(0, n) : null
      },
      close: () => closeSync(fd),
    }
  } catch (error) {
    closeSync(fd)
    throw error
  }
}
