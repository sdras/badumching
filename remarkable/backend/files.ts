/** What the tablet keeps on disk: config, the session, and the planner. All readable by root only. */
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs'
import { join } from 'node:path'
import type { KeyValue } from './cloud'
import type { Disk } from './sync'

/** Outside the app folder, so installing a new build keeps the session and any unsent changes. */
export const HOME = process.env.BADUMCHING_HOME ?? '/home/root/.local/share/badumching'

export interface Config {
  url: string
  key: string
  email: string
  timeZone: string
}

const at = (name: string) => join(HOME, name)

function read<T>(name: string): T | null {
  try {
    return JSON.parse(readFileSync(at(name), 'utf8')) as T
  } catch {
    return null
  }
}

/** Whole or not at all: a tablet can lose power halfway through a write. */
function write(name: string, value: unknown) {
  mkdirSync(HOME, { recursive: true, mode: 0o700 })
  const tmp = at(`${name}.tmp`)
  const fd = openSync(tmp, 'w', 0o600)
  try {
    writeSync(fd, JSON.stringify(value))
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(tmp, at(name))
}

export function loadConfig(): Config | null {
  const c = read<Partial<Config>>('config.json')
  return c?.url && c.key && c.email && c.timeZone ? (c as Config) : null
}

export const sessionStore: KeyValue = {
  getItem: (k) => read<Record<string, string>>('session.json')?.[k] ?? null,
  setItem: (k, v) => write('session.json', { ...read<Record<string, string>>('session.json'), [k]: v }),
  removeItem: (k) => {
    const { [k]: _gone, ...rest } = read<Record<string, string>>('session.json') ?? {}
    void _gone
    write('session.json', rest)
  },
}

/** One file per account, so signing in as someone else never mixes two planners. */
export function plannerDisk(userId: string): Disk {
  const name = `planner-${userId}.json`
  return {
    load() {
      const saved = read<{ base: never; local: never }>(name)
      if (saved?.base && saved.local) return saved
      // Something is there but can't be read: set it aside rather than write over it.
      if (existsSync(at(name))) renameSync(at(name), at(`${name}.unreadable`))
      return { base: null, local: null }
    },
    save: (s) => write(name, s),
    backup: (d) => write(`before-merge-${userId}.json`, d),
  }
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Reopened while the last run is still sending its changes: let it finish before touching the same files. */
export async function takeTurn(): Promise<void> {
  mkdirSync(HOME, { recursive: true, mode: 0o700 })
  const lock = at('running.pid')
  for (let waited = 0; ; waited += 100) {
    try {
      writeFileSync(lock, String(process.pid), { flag: 'wx' })
      return
    } catch {
      const pid = Number(existsSync(lock) ? readFileSync(lock, 'utf8') : 0)
      if (!pid || pid === process.pid || !alive(pid) || waited >= 12_000) {
        rmSync(lock, { force: true })
        continue
      }
      await new Promise((r) => setTimeout(r, 100))
    }
  }
}

export function giveUpTurn() {
  if (existsSync(at('running.pid')) && readFileSync(at('running.pid'), 'utf8') === String(process.pid)) rmSync(at('running.pid'), { force: true })
}

// Keep the optional transcription key out of synced data and the QML process.
export function transcriptionKey(userId: string) {
  return read<string>('claude-' + userId + '.json')
}

export function setTranscriptionKey(userId: string, key: string | null) {
  const name = 'claude-' + userId + '.json'
  if (key === null) rmSync(at(name), { force: true })
  else {
    if (!/^sk-ant-[A-Za-z0-9_-]{16,512}$/.test(key)) throw new Error('Expected an Anthropic API key.')
    write(name, key)
  }
}
