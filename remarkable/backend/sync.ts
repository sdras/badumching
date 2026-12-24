/**
 * Two-way sync for the tablet, as one more device on the account.
 *
 * It keeps to the contract src/sync.ts sets for every device, and merges with the same src/merge.ts:
 * the device remembers the document it last synced (`base`); a push lands only if the cloud still
 * holds exactly that; when it doesn't, the two are merged block by block and the push goes round
 * again. sync.test.ts here runs this file against the real web engine, so the two can't drift apart.
 *
 * Where the tablet is stricter than a browser, because it may sit in a drawer for months:
 *  - it never creates the cloud document. A new account starts on the web.
 *  - it never migrates a document, so an old tablet build can't rewrite what a newer web app added.
 *  - it refuses a document version it doesn't know.
 *  - it only rolls the week over when its clock agrees with the server's.
 */
import type { AppData } from '../../src/types'
import { deepEqual, mergeDocs } from '../../src/merge'
import { rolloverIfNeeded } from '../../src/week'

export interface Cloud {
  /** The planner document, or null when the account has none. Throws when it can't be reached. */
  fetchDoc(): Promise<unknown>
  /** The document's `updatedAt`: undefined when there is no row, null when the row has no stamp. */
  fetchStamp(): Promise<number | null | undefined>
  /** Replace the document only if the cloud copy still carries `expected`; false when it has moved on. */
  replaceDoc(doc: AppData, expected: number | undefined): Promise<boolean>
}

export interface Saved {
  base: AppData | null
  local: AppData | null
}

export interface Disk {
  load(): Saved
  save(s: Saved): void
  /** Keep a copy of a document from just before a merge changes it. */
  backup(d: AppData): void
}

export interface Clock {
  now(): number
  /** True once the server's clock has been seen and this one agrees with it. */
  trusted(): boolean
}

export type SyncState = 'idle' | 'syncing' | 'synced' | 'error'

const PUSH_DELAY = 800
const RETRY_MIN = 5_000
const RETRY_MAX = 60_000
const MAX_ROUNDS = 5

const stamp = (d: AppData) => d.updatedAt ?? 0

function sameContent(a: AppData, b: AppData): boolean {
  const { updatedAt: _a, ...x } = a
  const { updatedAt: _b, ...y } = b
  void _a
  void _b
  return deepEqual(x, y)
}

function asDoc(x: unknown): AppData {
  if (x === null || x === undefined) throw new Error('No planner on this account yet. Open badumching on your computer and sign in there first.')
  if (typeof x !== 'object' || !('week' in x) || !('lists' in x) || !('archive' in x)) throw new Error('The synced planner could not be read.')
  if ((x as { version?: unknown }).version !== 1) throw new Error('Your planner is from a newer badumching. Update the app on this tablet.')
  return x as AppData
}

export class TabletSync {
  state: SyncState = 'idle'
  error: string | null = null

  private base: AppData | null
  private doc: AppData | null
  private queue: Promise<void> = Promise.resolve()
  private pushTimer: ReturnType<typeof setTimeout> | undefined
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private retryDelay = RETRY_MIN
  private stopped = false
  private readonly cloud: Cloud
  private readonly disk: Disk
  private readonly clock: Clock
  private readonly changed: () => void

  constructor(cloud: Cloud, disk: Disk, clock: Clock, changed: () => void) {
    this.cloud = cloud
    this.disk = disk
    this.clock = clock
    this.changed = changed
    const saved = disk.load()
    this.base = saved.base
    this.doc = saved.local
  }

  get local(): AppData | null {
    return this.doc
  }

  /** True while this tablet holds changes the cloud doesn't have. */
  get pending(): boolean {
    return this.doc !== null && this.base !== null && stamp(this.doc) !== stamp(this.base)
  }

  /** Change the document. On disk before anything is drawn, and on its way to the cloud shortly after. */
  edit(fn: (d: AppData) => AppData): void {
    if (!this.doc) return
    const next = fn(this.doc)
    if (next === this.doc) return
    this.set(this.base, { ...next, updatedAt: this.after(this.doc) })
    clearTimeout(this.pushTimer)
    this.pushTimer = setTimeout(() => void this.run(() => this.push()), PUSH_DELAY)
  }

  /** Ask whether the cloud moved on, and send anything waiting. */
  check(): Promise<void> {
    return this.run(async () => {
      if (!this.base) return this.pull()
      const cloud = await this.cloud.fetchStamp()
      if (cloud === undefined || (cloud ?? undefined) !== this.base.updatedAt) return this.pull()
      this.rollover()
      if (this.pending) await this.push()
    })
  }

  /** Send what is waiting right now: the app is closing. */
  async flush(): Promise<void> {
    clearTimeout(this.pushTimer)
    if (this.pending) await this.run(() => this.push())
    this.stop()
  }

  stop(): void {
    this.stopped = true
    clearTimeout(this.pushTimer)
    clearTimeout(this.retryTimer)
  }

  /** A stamp that supersedes `over`, even when that device's clock ran ahead. */
  private after(over: AppData): number {
    return Math.max(this.clock.now(), stamp(over) + 1)
  }

  private set(base: AppData | null, local: AppData | null) {
    this.disk.save({ base, local })
    this.base = base
    this.doc = local
    this.changed()
  }

  /** Cloud steps run one after another, so a pull never lands in the middle of a push. */
  private run(step: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(async () => {
      if (this.stopped) return
      this.state = 'syncing'
      try {
        await step()
        this.state = 'synced'
        this.error = null
        this.retryDelay = RETRY_MIN
        clearTimeout(this.retryTimer)
      } catch (e) {
        this.state = 'error'
        this.error = e instanceof Error ? e.message : String(e)
        clearTimeout(this.retryTimer)
        if (!this.stopped) this.retryTimer = setTimeout(() => void this.check(), this.retryDelay)
        this.retryDelay = Math.min(this.retryDelay * 2, RETRY_MAX)
      }
      this.changed()
    })
    return this.queue
  }

  private async pull(): Promise<void> {
    this.reconcile(asDoc(await this.cloud.fetchDoc()))
    this.rollover()
    if (this.pending) await this.push()
  }

  private async push(round = 0): Promise<void> {
    if (!this.base || !this.doc) return this.pull()
    if (!this.pending) return
    const sent = this.doc
    if (await this.cloud.replaceDoc(sent, this.base.updatedAt)) {
      // Edits made while that was in the air stay in `doc`, and stay pending.
      this.set(sent, this.doc)
      return
    }
    this.reconcile(asDoc(await this.cloud.fetchDoc()))
    if (!this.pending) return
    if (round >= MAX_ROUNDS) throw new Error('Another device kept saving. Trying again shortly.')
    return this.push(round + 1)
  }

  private reconcile(remote: AppData) {
    const local = this.doc
    if (!local || !this.pending || sameContent(local, remote)) {
      this.set(remote, remote)
      return
    }
    this.disk.backup(local)
    const merged = mergeDocs(this.base, local, remote)
    this.set(remote, sameContent(merged, remote) ? remote : { ...merged, updatedAt: this.after(remote) })
  }

  /** Monday: the same rollover every device makes, with the same ids, so two devices doing it is harmless. */
  private rollover() {
    if (!this.doc || !this.clock.trusted()) return
    const rolled = rolloverIfNeeded(this.doc)
    if (rolled !== this.doc) this.set(this.base, { ...rolled, updatedAt: this.after(this.doc) })
  }
}
