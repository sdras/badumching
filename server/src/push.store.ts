import type { SupabaseClient } from '@supabase/supabase-js'
import type { AppData } from '../../src/types'
import type { Device, PushStore, Snoozed } from './push'

function ok<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message)
  return data
}

/** Uses the secret key, so every query names its user itself. */
export class SupabasePushStore implements PushStore {
  constructor(private readonly db: SupabaseClient) {}

  async devices(userId?: string) {
    const query = this.db.from('push_devices').select('endpoint, userId:user_id, p256dh, auth, timezone').order('created_at', { ascending: false })
    return ok(await (userId ? query.eq('user_id', userId) : query)) as unknown as Device[]
  }

  async removeDevice(endpoint: string) {
    ok(await this.db.from('push_devices').delete().eq('endpoint', endpoint))
  }

  async touch(endpoint: string) {
    ok(await this.db.from('push_devices').update({ last_sent_at: new Date().toISOString() }).eq('endpoint', endpoint))
  }

  async planner(userId: string) {
    const row = ok(await this.db.from('planners').select('data').eq('user_id', userId).maybeSingle())
    return (row?.data as AppData | undefined) ?? null
  }

  async sent(userId: string, keys: string[]) {
    const rows = ok(await this.db.from('push_sent').select('key').eq('user_id', userId).in('key', keys))
    return (rows ?? []).map((r) => r.key as string)
  }

  async countSince(userId: string, since: Date) {
    const { count, error } = await this.db
      .from('push_sent')
      .select('key', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('counted', true)
      .gte('sent_at', since.toISOString())
    if (error) throw new Error(error.message)
    return count ?? 0
  }

  async claim(userId: string, key: string, counted: boolean) {
    const { error } = await this.db.from('push_sent').insert({ user_id: userId, key, counted })
    if (error && error.code !== '23505') throw new Error(error.message)
    return !error
  }

  async queue(s: Snoozed) {
    ok(await this.db.from('push_queue').insert({ user_id: s.userId, title: s.title, body: s.body, goal_id: s.goalId, due_at: s.dueAt.toISOString() }))
  }

  async takeDue(now: Date) {
    const rows = ok(await this.db.from('push_queue').delete().lte('due_at', now.toISOString()).select('user_id, title, body, goal_id, due_at'))
    return (rows ?? []).map((r) => ({ userId: r.user_id, title: r.title, body: r.body, goalId: r.goal_id ?? undefined, dueAt: new Date(r.due_at) }))
  }
}
