/** The account and the `planners` row, over supabase-js: the same table, filters and sign-in the web app uses. */
import { createClient, isAuthRetryableFetchError, type AuthError, type SupabaseClient } from '@supabase/supabase-js'
import type { AppData } from '../../src/types'
import type { Clock, Cloud } from './sync'

const TABLE = 'planners'
/** Where supabase-js keeps the session in `sessionStore`. */
const SESSION_KEY = 'session'
const TIMEOUT = 20_000
/** How far this clock may be from the server's and still be believed about which week it is. */
const MAX_SKEW = 5 * 60_000

export interface KeyValue {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Learns the server's time from its answers: a tablet that was flat for a month may have the date wrong. */
export class ServerClock implements Clock {
  private skew: number | null = null
  seen(res: Response) {
    const at = Date.parse(res.headers.get('date') ?? '')
    if (!Number.isNaN(at)) this.skew = at - Date.now()
  }
  now() {
    return Math.round(Date.now() + (this.skew ?? 0))
  }
  trusted() {
    return this.skew !== null && Math.abs(this.skew) < MAX_SKEW
  }
}

export function connect(url: string, key: string, storage: KeyValue, clock: ServerClock): SupabaseClient {
  return createClient(url, key, {
    auth: { storage, storageKey: SESSION_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    global: {
      fetch: async (input, init) => {
        const signal = init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(TIMEOUT)]) : AbortSignal.timeout(TIMEOUT)
        const res = await fetch(input, { ...init, signal })
        clock.seen(res)
        return res
      },
    },
  })
}

/**
 * Whose session is on disk. Opened offline with an expired token, supabase-js reports no session at
 * all until it can refresh, but the week should still be there to read and tick off.
 */
export function storedUser(storage: KeyValue): string | null {
  try {
    return (JSON.parse(storage.getItem(SESSION_KEY) ?? 'null') as { user?: { id?: string } } | null)?.user?.id ?? null
  } catch {
    return null
  }
}

const UNREACHABLE = 'No connection. Changes stay on this tablet until it is back.'

export function plannerRow(client: SupabaseClient, userId: string): Cloud {
  // An answer from the database carries a code; a request that never got there doesn't.
  const fail = (e: { message: string; code?: string }): never => {
    throw new Error(e.code ? e.message : UNREACHABLE)
  }
  return {
    async fetchDoc() {
      const { data, error } = await client.from(TABLE).select('data').eq('user_id', userId).maybeSingle()
      if (error) fail(error)
      return (data as { data?: unknown } | null)?.data ?? null
    },
    async fetchStamp() {
      const { data, error } = await client.from(TABLE).select('data->>updatedAt').eq('user_id', userId).maybeSingle()
      if (error) fail(error)
      if (!data) return undefined
      const at = (data as { updatedAt?: string | null }).updatedAt
      return at == null ? null : Number(at)
    },
    async replaceDoc(doc: AppData, expected) {
      const row = { user_id: userId, data: doc, updated_at: new Date().toISOString() }
      const filter = client.from(TABLE).update(row).eq('user_id', userId)
      const { data, error } = await (expected == null
        ? filter.is('data->>updatedAt', null)
        : filter.eq('data->>updatedAt', String(expected))
      ).select('user_id')
      if (error) fail(error)
      return !!data?.length
    },
  }
}

/** Another device saved. The document itself is fetched by the check this sets off. */
export function onRemoteSave(client: SupabaseClient, userId: string, cb: () => void) {
  return client
    .channel(`planner-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: TABLE, filter: `user_id=eq.${userId}` }, cb)
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') cb()
    })
}

export function authProblem(e: AuthError): Error {
  if (isAuthRetryableFetchError(e)) return new Error('No connection. Try again once the tablet is on Wi-Fi.')
  return new Error(/expired|invalid/i.test(e.message) ? 'That did not work. Check it, or send another code.' : e.message)
}

// The USB helper passes an unopened link, never a redirect to visit. Use this
// tablet's project and discard tracking parameters before verifying the token.
export function plannerLink(input: string, project: string): string {
  const invalid = new Error('Expected a magic link for the Supabase project configured on this tablet.')
  let link: URL
  try {
    link = new URL(input.trim())
    if (link.origin === 'https://www.google.com' && link.pathname === '/url') {
      link = new URL(link.searchParams.get('q') || link.searchParams.get('url') || '')
    }
  } catch {
    throw invalid
  }
  const type = link.searchParams.get('type')
  const token = link.searchParams.get('token') || link.searchParams.get('token_hash')
  if (link.protocol !== 'https:' || link.origin !== new URL(project).origin || link.username || link.password ||
      link.pathname !== '/auth/v1/verify' || (type !== 'magiclink' && type !== 'email') ||
      !token || !/^[a-zA-Z0-9._~-]{16,512}$/.test(token)) throw invalid
  return link.origin + '/auth/v1/verify?' + new URLSearchParams({ type, token })
}

/**
 * Sign in with the emailed code, the emailed link, or the handoff code a signed-in browser copies
 * (`bdc1:`…), the same three things the web app's Sync panel takes.
 */
export async function signInWith(client: SupabaseClient, email: string, input: string): Promise<void> {
  const text = input.trim()
  const link = /https?:\/\/\S+/.exec(text)?.[0]
  let result: { error: AuthError | null }
  if (text.startsWith('bdc1:')) {
    result = await client.auth.refreshSession({ refresh_token: text.slice(5).trim() })
  } else if (link) {
    const q = new URL(link).searchParams
    const token_hash = q.get('token') ?? q.get('token_hash')
    if (!token_hash) throw new Error('That link has no sign-in token in it.')
    const kind = q.get('type')
    result = await client.auth.verifyOtp({ token_hash, type: kind === 'email' || kind === 'signup' || kind === 'recovery' ? kind : 'magiclink' })
  } else {
    result = await client.auth.verifyOtp({ email, token: text.replace(/[\s-]/g, ''), type: 'email' })
  }
  if (result.error) throw authProblem(result.error)
}
