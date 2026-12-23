import '../src/browser'
import { describe, expect, it } from 'vitest'
import { isPushService, PushSender, wallClock, type Device, type Message, type PushStore, type Snoozed } from '../src/push'
import { defaultData } from '../../src/store'
import type { AppData } from '../../src/types'

class MemoryPush implements PushStore {
  list: Device[] = [{ endpoint: 'https://fcm.googleapis.com/a', userId: 'me', p256dh: 'p', auth: 'a', timezone: 'Europe/London' }]
  doc: AppData = defaultData()
  keys = new Map<string, boolean>()
  snoozed: Snoozed[] = []
  async devices(userId?: string) {
    return this.list.filter((d) => !userId || d.userId === userId)
  }
  async removeDevice(endpoint: string) {
    this.list = this.list.filter((d) => d.endpoint !== endpoint)
  }
  async touch() {}
  async planner() {
    return this.doc
  }
  async sent(_: string, keys: string[]) {
    return keys.filter((k) => this.keys.has(k))
  }
  async countSince() {
    return [...this.keys.values()].filter(Boolean).length
  }
  async claim(_: string, key: string, counted: boolean) {
    if (this.keys.has(key)) return false
    this.keys.set(key, counted)
    return true
  }
  async queue(s: Snoozed) {
    this.snoozed.push(s)
  }
  async takeDue(now: Date) {
    const due = this.snoozed.filter((s) => s.dueAt <= now)
    this.snoozed = this.snoozed.filter((s) => s.dueAt > now)
    return due
  }
}

function setup(result: 'sent' | 'gone' = 'sent') {
  const store = new MemoryPush()
  const out: Message[] = []
  const sender = new PushSender(store, async (_, m) => (out.push(m), result))
  const monday = store.doc.week.start
  const date = new Date(`${monday}T12:00:00Z`)
  store.doc.week.days.mon = [{ id: 't', type: 'todo', text: 'Call', done: false, at: wallClock(date, 'Europe/London').toTimeString().slice(0, 5) }]
  return { store, out, sender, date }
}

describe('push sender', () => {
  it('sends a due item once', async () => {
    const { sender, out, date } = setup()
    await sender.tick(date)
    await sender.tick(date)
    expect(out.filter((m) => m.title === 'Call')).toHaveLength(1)
  })

  it('forgets a device the browser dropped', async () => {
    const { sender, store, date } = setup('gone')
    await sender.tick(date)
    expect(store.list).toEqual([])
  })

  it('sends a snoozed reminder after 30 minutes', async () => {
    const { sender, out, date } = setup()
    await sender.snooze('me', 'Later', 'b', 'g', date)
    await sender.tick(date)
    expect(out.some((m) => m.title === 'Later')).toBe(false)
    await sender.tick(new Date(date.getTime() + 31 * 60_000))
    expect(out.find((m) => m.title === 'Later')?.url).toBe('/?nudge=g')
  })

  it('posts only to browser push services', () => {
    expect(isPushService('https://web.push.apple.com/x')).toBe(true)
    for (const bad of ['http://fcm.googleapis.com/x', 'https://evil.com/x', 'https://fcm.googleapis.com.evil.com/', 'https://localhost/', 'nonsense']) {
      expect(isPushService(bad)).toBe(false)
    }
  })

  it('reads the wall clock of a time zone', () => {
    expect(wallClock(new Date('2026-07-01T12:00:00Z'), 'Europe/Berlin').getHours()).toBe(14)
  })
})
