import './browser'
import { DAILY_CAP, nudgesDue, wins } from '../../src/nudges'
import { migrate, rolloverIfNeeded } from '../../src/week'
import type { AppData } from '../../src/types'

export interface Device {
  endpoint: string
  userId: string
  p256dh: string
  auth: string
  timezone: string
}

export interface Message {
  title: string
  body: string
  tag: string
  url: string
}

export interface Snoozed {
  userId: string
  title: string
  body: string
  goalId?: string
  dueAt: Date
}

export interface PushStore {
  /** Every registered device, newest first. */
  devices(userId?: string): Promise<Device[]>
  removeDevice(endpoint: string): Promise<void>
  touch(endpoint: string): Promise<void>
  planner(userId: string): Promise<AppData | null>
  /** Which of `keys` have gone out already. */
  sent(userId: string, keys: string[]): Promise<string[]>
  countSince(userId: string, since: Date): Promise<number>
  /** Records a key; false when it was there already, so two senders never both send. */
  claim(userId: string, key: string, counted: boolean): Promise<boolean>
  queue(snoozed: Snoozed): Promise<void>
  /** Removes and returns the snoozed reminders that are due. */
  takeDue(now: Date): Promise<Snoozed[]>
}

/** Delivers one message to one device; 'gone' when the browser dropped the subscription. */
export type Deliver = (device: Device, message: Message) => Promise<'sent' | 'gone'>

/** A device address is the user's own input and the server posts to it, so only browser push services pass. */
export function isPushService(endpoint: string): boolean {
  try {
    const url = new URL(endpoint)
    return url.protocol === 'https:' && /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(url.hostname)
  } catch {
    return false
  }
}

/** A Date whose local getters read the wall clock in `timezone`, which is what the planner's helpers use. */
export function wallClock(now: Date, timezone: string): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(now)
      .map((p) => [p.type, Number(p.value)]),
  )
  return new Date(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
}

const link = (goalId?: string) => (goalId ? `/?nudge=${encodeURIComponent(goalId)}` : '/')

export class PushSender {
  private busy = false

  constructor(
    private readonly store: PushStore,
    private readonly deliver: Deliver,
  ) {}

  async send(userId: string, message: Message, devices?: Device[]): Promise<number> {
    let count = 0
    for (const device of devices ?? (await this.store.devices(userId))) {
      if (!isPushService(device.endpoint)) continue
      try {
        if ((await this.deliver(device, message)) === 'gone') await this.store.removeDevice(device.endpoint)
        else {
          count++
          await this.store.touch(device.endpoint)
        }
      } catch (e) {
        console.warn(`Push to a device failed: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    return count
  }

  snooze(userId: string, title: string, body: string, goalId?: string, now = new Date()) {
    return this.store.queue({ userId, title, body, goalId, dueAt: new Date(now.getTime() + 30 * 60_000) })
  }

  /** One pass over everyone with a device. */
  async tick(now = new Date()): Promise<void> {
    if (this.busy) return
    this.busy = true
    try {
      for (const s of await this.store.takeDue(now)) {
        await this.send(s.userId, { title: s.title, body: s.body, tag: `snooze:${s.goalId ?? ''}`, url: link(s.goalId) })
      }
      const byUser = new Map<string, Device[]>()
      for (const d of await this.store.devices()) byUser.set(d.userId, [...(byUser.get(d.userId) ?? []), d])
      for (const [userId, devices] of byUser) {
        // One person's bad data must not stop everyone after them.
        await this.tickUser(userId, devices, now).catch((e: unknown) => console.warn(`Push for one account failed: ${e instanceof Error ? e.message : String(e)}`))
      }
    } finally {
      this.busy = false
    }
  }

  private async tickUser(userId: string, devices: Device[], now: Date) {
    const doc = await this.store.planner(userId)
    if (!doc) return
    // Rolled over in memory only: a week nobody has opened yet must not repeat last week's times.
    const data = rolloverIfNeeded(migrate(doc))
    // The newest device says where the person is.
    const local = wallClock(now, devices[0].timezone)

    // Phases finished before notifications were switched on are history, not news.
    if (!(await this.store.sent(userId, ['baseline'])).length) {
      for (const w of wins(data)) await this.store.claim(userId, w.key, false)
      await this.store.claim(userId, 'baseline', false)
    }

    const due = nudgesDue(data, local)
    if (!due.length) return
    const sent = new Set(await this.store.sent(userId, due.map((n) => n.key)))
    const midnight = new Date(now.getTime() - (local.getHours() * 60 + local.getMinutes()) * 60_000)
    let count = await this.store.countSince(userId, midnight)
    for (const nudge of due) {
      const counted = nudge.kind !== 'items'
      if (sent.has(nudge.key) || (counted && count >= DAILY_CAP)) continue
      if (!(await this.store.claim(userId, nudge.key, counted))) continue
      if (counted) count++
      await this.send(userId, { title: nudge.title, body: nudge.body, tag: nudge.key, url: nudge.url ?? link(nudge.goalId) }, devices)
    }
  }
}
