/**
 * The tablet's sync against the real web engine and store (src/sync.ts, src/store.ts), sharing one
 * fake Supabase. If either side changes what it expects of the other, this is where it shows.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppData, Block, DayKey } from '../../src/types'
import { onRemoteSave, plannerRow } from './cloud'
import { addTodo, moveToDay, setDone } from './planner'
import { appendTranscript } from '../../src/ink'
import { pageBook } from './pages'
import { editPost, readInk, socialView } from './social'
import { TabletSync, type Clock, type Saved } from './sync'

const UID = 'u1'

const H = vi.hoisted(() => {
  type Row = { user_id: string; data: Record<string, unknown> | null }
  type Listener = { hear: (payload: unknown) => void; side: 'web' | 'tablet' }
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T
  const cloud = { row: null as Row | null, listeners: new Set<Listener>(), offline: { web: false, tablet: false }, writes: 0, deaf: false, dropReply: false }
  const auth = { cb: null as ((event: string, session: unknown) => void) | null }
  const tick = () => new Promise<void>((r) => setTimeout(r, 1))

  /** Enough of PostgREST and Realtime for both engines. */
  function client(side: 'web' | 'tablet') {
    const stampOf = (r: Row) => (r.data?.updatedAt == null ? null : String(r.data.updatedAt))
    const from = () => {
      const q = { op: 'select', cols: '', row: null as Row | null, stamp: undefined as string | null | undefined }
      const exec = async () => {
        await tick()
        if (cloud.offline[side]) return { data: null, error: { message: 'Failed to fetch' } }
        const hit = cloud.row && (q.stamp === undefined || stampOf(cloud.row) === q.stamp) ? cloud.row : null
        if (q.op === 'select') return { data: hit && (q.cols === 'data' ? { data: clone(hit.data) } : { updatedAt: stampOf(hit) }), error: null }
        if (q.op === 'insert' && cloud.row) return { data: null, error: { code: '23505', message: 'duplicate key' } }
        if (q.op === 'update' && !hit) return { data: [], error: null }
        cloud.row = clone(q.row!)
        cloud.writes++
        if (!cloud.deaf) for (const l of cloud.listeners) setTimeout(() => l.hear({ new: clone(cloud.row) }), 1)
        if (cloud.dropReply) {
          cloud.dropReply = false
          return { data: null, error: { message: 'Connection lost' } }
        }
        return { data: q.op === 'update' ? [{ user_id: q.row!.user_id }] : null, error: null }
      }
      const chain = {
        select: (cols: string) => ((q.cols = cols), chain),
        update: (row: Row) => ((q.op = 'update'), (q.row = row), chain),
        insert: (row: Row) => ((q.op = 'insert'), (q.row = row), chain),
        eq: (col: string, v: string) => (col === 'data->>updatedAt' && (q.stamp = v), chain),
        is: () => ((q.stamp = null), chain),
        maybeSingle: () => chain,
        then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) => exec().then(ok, no),
      }
      return chain
    }
    const channel = () => {
      let hear: (payload: unknown) => void = () => {}
      const ch = {
        on: (_e: string, _f: unknown, cb: (payload: unknown) => void) => ((hear = cb), ch),
        subscribe: (cb: (status: string) => void) => {
          cloud.listeners.add({ hear, side })
          setTimeout(() => cb('SUBSCRIBED'), 1)
          return ch
        },
      }
      return ch
    }
    return { from, channel, removeChannel: async () => {}, auth: { onAuthStateChange: (cb: typeof auth.cb) => void (auth.cb = cb) } }
  }
  return { cloud, client, auth, web: client('web') }
})

vi.mock('../../src/supabase', () => ({ supabase: H.web, openedFromSignInLink: false, signInLinkError: null }))
vi.mock('../../src/covers', () => ({
  isDataUrl: () => false,
  slimEmbedded: async () => null,
  migrateCovers: async () => null,
  carryImages: (_a: unknown, _b: unknown, c: unknown) => c,
  withoutEmbeddedImages: (d: unknown) => d,
}))

const settle = (ms = 3000) => vi.advanceTimersByTimeAsync(ms)
/** Wait for a cloud step while the fake clock runs. */
const through = async (step: Promise<void>) => {
  await settle()
  await step
}
const cloudDoc = () => H.cloud.row!.data as unknown as AppData
const ids = (d: AppData | null, k: DayKey) => d!.week.days[k].map((b) => b.id)
const block = (d: AppData | null, id: string) => Object.values(d!.week.days).flat().find((b) => b.id === id)
const put = (day: DayKey, b: Block) => (d: AppData): AppData => ({ ...d, week: { ...d.week, days: { ...d.week.days, [day]: [...d.week.days[day], b] } } })
const todo = (id: string, text = id): Block => ({ id, type: 'todo', text, done: false })

async function web() {
  vi.resetModules()
  const { useStore, defaultData } = await import('../../src/store')
  const { startSync, useSync } = await import('../../src/sync')
  useStore.setState({ data: put('tue', todo('b'))(put('tue', todo('a'))(defaultData())) })
  startSync()
  H.auth.cb!('SIGNED_IN', { user: { id: UID, email: 'me@example.com' } })
  await settle()
  return {
    doc: () => useStore.getState().data,
    status: () => useSync.getState(),
    store: () => useStore.getState(),
    edit: (fn: (d: AppData) => AppData) => useStore.getState().replaceData({ ...fn(useStore.getState().data), updatedAt: Date.now() }),
  }
}

function tablet(disk = { saved: { base: null, local: null } as Saved, backups: [] as AppData[] }, clock: Clock = { now: () => Date.now(), trusted: () => true }) {
  const client = H.client('tablet') as unknown as SupabaseClient
  const sync = new TabletSync(
    plannerRow(client, UID),
    {
      load: () => JSON.parse(JSON.stringify(disk.saved)) as Saved,
      save: (s) => void (disk.saved = JSON.parse(JSON.stringify(s)) as Saved),
      backup: (d) => void disk.backups.push(d),
    },
    clock,
    () => {},
  )
  onRemoteSave(client, UID, () => void sync.check())
  return { sync, disk }
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 24, 10) })
  Object.assign(H.cloud, { row: null, offline: { web: false, tablet: false }, writes: 0, deaf: false, dropReply: false })
  H.cloud.listeners.clear()
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) })
  vi.stubGlobal('window', { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener() {} })
  vi.stubGlobal('document', { hidden: false, addEventListener() {} })
  vi.stubGlobal('navigator', { onLine: true })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a tablet beside the web app', () => {
  it('carries changes both ways, each sent once', async () => {
    const w = await web()
    const { sync } = tablet()
    await settle()
    expect(ids(sync.local, 'tue')).toEqual(['a', 'b'])

    const writes = H.cloud.writes
    sync.edit((d) => setDone(d, 'a', true))
    expect(sync.pending).toBe(true)
    await settle()
    expect(block(w.doc(), 'a')?.done).toBe(true)
    expect(sync.pending).toBe(false)

    w.store().moveBlock({ kind: 'day', day: 'tue' }, 'b', { kind: 'day', day: 'fri' })
    await settle()
    expect(ids(sync.local, 'fri')).toEqual(['b'])
    expect(H.cloud.writes).toBe(writes + 2)
    expect(w.status()).toMatchObject({ status: 'synced', pending: false })
  })

  it('shares the social calendar with the web store, keeping a post and its notes together', async () => {
    const w = await web()
    const listId = 'social'
    const date = '2026-12-26'
    const idea: Block = { id: 'idea', type: 'bullet', text: 'Launch', children: [todo('note')] }
    w.edit((d) => ({ ...d, lists: [...d.lists, { id: listId, name: 'Posts', kind: 'social', items: [idea] }] }))
    await settle()
    const { sync } = tablet()
    await settle()
    sync.edit((d) => editPost(d, { listId, date: '', id: idea.id, to: date }, ''))
    await settle()
    expect(w.doc().lists.find((l) => l.id === listId)?.schedule?.[date][0]).toMatchObject({ ...idea, fields: { status: 'idea' } })
    w.store().updateBlock({ kind: 'schedule', listId, date }, idea.id, { fields: { status: 'scheduled' } })
    await settle()
    expect(socialView(sync.local!, new Date(), { listId, date })?.rows[0]).toMatchObject({ id: idea.id, state: 'scheduled' })
    sync.edit((d) => editPost(d, { listId, date, id: idea.id, text: 'Launch day\n\nQ&A at noon' }, ''))
    await settle()
    expect(w.doc().lists.find((l) => l.id === listId)?.schedule?.[date][0]).toMatchObject({
      text: 'Launch day<br><br>Q&amp;A at noon', children: idea.children, fields: { status: 'scheduled' },
    })
    w.store().updateBlock({ kind: 'schedule', listId, date }, idea.id, { text: 'New time<br>See you at two.' })
    await settle()
    expect(socialView(sync.local!, new Date(), { listId, date })?.rows[0].text).toBe('New time\nSee you at two.')
  })

  it('syncs a handwritten document block and keeps the pen strokes after a web edit', async () => {
    const w = await web()
    const listId = 'notes'
    w.edit(d => ({ ...d, lists: [...d.lists, { id: listId, name: 'Notes', kind: 'doc', items: [] }] }))
    await settle()
    const { sync } = tablet()
    await settle()
    const strokes = [[36, 28, 95, 32]]
    sync.edit(d => {
      const page = pageBook(d, { list: listId }, new Date())
      return page.submit(page.view().actions[1].key, { text: '', strokes }).data!
    })
    await settle()
    const block = w.doc().lists.find(l => l.id === listId)!.items[0]
    expect(block.ink?.strokes).toEqual(strokes)
    const text = appendTranscript(block.text, 'Sketch & plan\nNext line')
    w.store().updateBlock({ kind: 'list', listId }, block.id, { text })
    await settle()
    expect(sync.local!.lists.find(l => l.id === listId)!.items[0]).toEqual({ ...block, text })
    sync.edit(d => {
      const page = pageBook(d, { list: listId }, new Date())
      const key = page.view().rows[0].key
      const form = page.form(key)!
      expect(form.text).toBe('Sketch & plan\nNext line')
      return page.submit(key, { text: form.text + ' edited' }).data!
    })
    await settle()
    expect(w.doc().lists.find(l => l.id === listId)!.items[0]).toEqual({ ...block, text: text + ' edited' })
  })

  it('reopens offline handwriting from disk and merges new strokes with a web transcription', async () => {
    const w = await web()
    const listId = 'social'
    w.edit((d) => ({ ...d, lists: [...d.lists, { id: listId, name: 'Posts', kind: 'social', items: [] }] }))
    await settle()
    const { sync, disk } = tablet()
    await settle()
    const loc = { listId, date: '' }
    const strokes = [[12, 20, 22, 50]]
    H.cloud.offline.tablet = true
    sync.edit((d) => editPost(d, { ...loc, stage: 'draft', strokes }, 'p'))
    sync.stop()
    const reopened = tablet(disk).sync
    const request = { ...loc, id: 'p', inkId: 'p' }
    expect(readInk(reopened.local!, request)).toEqual(strokes)
    H.cloud.offline.tablet = false
    await through(reopened.check())
    const webPost = () => w.doc().lists.find((l) => l.id === listId)!.items[0]
    expect(webPost()).toMatchObject({ text: '', ink: { id: 'p', strokes } })
    H.cloud.offline.tablet = true
    const continued = [...strokes, [300, 200]]
    reopened.edit((d) => editPost(d, { ...request, strokes: continued }, 'next'))
    w.store().updateBlock({ kind: 'list', listId }, 'p', { text: 'A thought<br>and another' })
    await settle()
    H.cloud.offline.tablet = false
    await through(reopened.check())
    expect(webPost()).toMatchObject({ text: 'A thought<br>and another', ink: { id: 'next', strokes: continued } })
    expect(reopened.local!.lists.find((l) => l.id === listId)!.items[0]).toEqual(webPost())
  })

  it('merges what both did while the tablet was offline', async () => {
    const w = await web()
    const { sync, disk } = tablet()
    await settle()
    H.cloud.offline.tablet = true
    sync.edit((d) => setDone(d, 'a', true))
    sync.edit((d) => addTodo(d, 'wed', 'From the tablet', 't'))
    w.edit((d) => moveToDay(d, 'a', 'thu'))
    w.store().updateBlock({ kind: 'day', day: 'tue' }, 'b', { text: 'Call Sam' })
    await settle()
    expect(sync).toMatchObject({ state: 'error', pending: true })

    H.cloud.offline.tablet = false
    await through(sync.check())
    await settle()
    for (const d of [w.doc(), sync.local, cloudDoc()]) {
      expect(ids(d, 'thu')).toEqual(['a'])
      expect(block(d, 'a')?.done).toBe(true)
      expect(block(d, 'b')?.text).toBe('Call Sam')
      expect(ids(d, 'wed')).toEqual(['t'])
    }
    expect(disk.backups).toHaveLength(1)
    expect(sync.pending || w.status().pending).toBe(false)
  })

  it('settles when both save at the same moment', async () => {
    const w = await web()
    const { sync } = tablet()
    await settle()
    for (let i = 0; i < 5; i++) {
      sync.edit((d) => addTodo(d, 'mon', `tablet ${i}`, `t${i}`))
      w.edit(put('mon', todo(`w${i}`)))
      await settle(900)
    }
    await settle(10_000)
    const all = [0, 1, 2, 3, 4].flatMap((i) => [`t${i}`, `w${i}`]).sort()
    for (const d of [w.doc(), sync.local, cloudDoc()]) expect(ids(d, 'mon').sort()).toEqual(all)
  })

  it('sends an edit made while the last one was in the air', async () => {
    const w = await web()
    const { sync } = tablet()
    await settle()
    sync.edit((d) => setDone(d, 'a', true))
    await settle(800)
    sync.edit((d) => setDone(d, 'b', true))
    await settle()
    expect([block(w.doc(), 'a')?.done, block(w.doc(), 'b')?.done]).toEqual([true, true])
  })

  it('does not double anything when a save lands but its answer is lost', async () => {
    await web()
    const { sync } = tablet()
    await settle()
    H.cloud.dropReply = true
    sync.edit((d) => addTodo(d, 'wed', 'Once', 't'))
    await settle(20_000)
    expect(ids(cloudDoc(), 'wed')).toEqual(['t'])
    expect(sync).toMatchObject({ pending: false, state: 'synced' })
  })

  it('keeps unsent work across a restart, and brings pages it never shows through untouched', async () => {
    const w = await web()
    w.edit((d) => ({ ...d, lists: [{ id: 'p', name: 'Later kind', kind: 'mindmap', items: [], nodes: [{ x: 1 }] } as unknown as AppData['lists'][number]] }))
    await settle()
    const first = tablet()
    await settle()
    H.cloud.offline.tablet = true
    first.sync.edit((d) => setDone(d, 'a', true))
    await through(first.sync.flush())

    H.cloud.offline.tablet = false
    const again = tablet(first.disk)
    expect(block(again.sync.local, 'a')?.done).toBe(true)
    await settle()
    expect(block(cloudDoc(), 'a')?.done).toBe(true)
    expect(cloudDoc().lists[0]).toMatchObject({ kind: 'mindmap', nodes: [{ x: 1 }] })
  })

  it('sends at once when it is closed', async () => {
    await web()
    const { sync } = tablet()
    await settle()
    sync.edit((d) => setDone(d, 'a', true))
    void sync.flush()
    await settle(50)
    expect(block(cloudDoc(), 'a')?.done).toBe(true)
  })
})

describe('what a tablet will not do', () => {
  it('never creates a planner, or writes to one from a newer app', async () => {
    const { sync } = tablet()
    await settle()
    expect(sync.error).toMatch(/No planner/)
    await web()
    H.cloud.row = { user_id: UID, data: { ...cloudDoc(), version: 2, updatedAt: Date.now() + 1 } as unknown as Record<string, unknown> }
    sync.edit((d) => setDone(d, 'a', true))
    await settle(20_000)
    expect(sync.error).toMatch(/newer/)
    expect(cloudDoc()).toMatchObject({ version: 2 })
    expect(block(cloudDoc(), 'a')?.done).toBe(false)
    // The tick is still here, waiting for an update that understands the document.
    expect(sync.pending).toBe(true)
  })

  it('rolls the week over like the web app, but not on a clock it cannot trust', async () => {
    const w = await web()
    const good = tablet()
    const bad = tablet(undefined, { now: () => Date.now(), trusted: () => false })
    await settle()
    H.cloud.listeners.clear()
    H.cloud.offline.web = true
    vi.setSystemTime(new Date(2026, 11, 28, 8))
    await through(bad.sync.check())
    expect(bad.sync.local!.week.start).toBe('2026-12-21')

    await through(good.sync.check())
    expect(good.sync.local!.week.start).toBe('2026-12-28')
    // The web app makes its own rollover, unaware of the tablet's; the two become one.
    w.store().rolloverNow()
    H.cloud.offline.web = false
    await settle(90_000)
    await through(good.sync.check())
    for (const d of [w.doc(), good.sync.local]) {
      expect(d!.archive).toHaveLength(1)
      expect(d!.week.days.notes.filter((b) => b.carried)).toHaveLength(2)
    }
  })
})
