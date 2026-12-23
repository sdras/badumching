import { supabase } from './supabase'

/** Turning this device's push notifications on and off, and listing the devices that get them. */

const SCOPE = '/push-scope/'
const HERE = 'badumching:push'
const TABLE = 'push_devices'

export interface Device {
  endpoint: string
  label: string
  created_at: string
  last_sent_at: string | null
}

export const pushSupported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** The endpoint this browser is registered under, if it is. */
export const thisDevice = () => localStorage.getItem(HERE)

export const isPushWorker = (scope: string) => scope.endsWith(SCOPE)

function deviceLabel(ua = navigator.userAgent): string {
  const machine = /iPhone|iPad|Android|Mac|Windows|Linux/.exec(ua)?.[0] ?? 'Device'
  const browser = /Edg/.test(ua) ? 'Edge' : /Firefox/.test(ua) ? 'Firefox' : /Chrome/.test(ua) ? 'Chrome' : 'Safari'
  return `${machine} · ${browser}`
}

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

async function api(path: string, body?: unknown): Promise<Response> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token
  const res = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw new Error('The notification server is not reachable or not set up yet.')
  return res
}

export async function enablePush(): Promise<void> {
  if (!supabase) throw new Error('Sync is not set up, so this site cannot send notifications.')
  const { data: auth } = await supabase.auth.getSession()
  if (!auth.session) throw new Error('Sign in under Sync first.')
  // Asked first: browsers only allow the prompt straight after a tap.
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked for this site.')
  const { key } = (await (await api('/push/key')).json()) as { key: string }
  const registration = await navigator.serviceWorker.register('/push-sw.js', { scope: SCOPE })
  const worker = registration.installing ?? registration.waiting
  if (worker) await new Promise<void>((done) => worker.addEventListener('statechange', () => worker.state === 'activated' && done()))
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })
  const json = subscription.toJSON()
  const { error } = await supabase.from(TABLE).upsert({
    endpoint: subscription.endpoint,
    user_id: auth.session.user.id,
    p256dh: json.keys?.p256dh,
    auth: json.keys?.auth,
    label: deviceLabel(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  })
  if (error) throw new Error(error.message)
  localStorage.setItem(HERE, subscription.endpoint)
}

export async function listDevices(): Promise<Device[]> {
  if (!supabase) return []
  const { data, error } = await supabase.from(TABLE).select('endpoint, label, created_at, last_sent_at').order('created_at')
  if (error) throw new Error(error.message)
  return data as Device[]
}

export async function removeDevice(endpoint: string): Promise<void> {
  if (!supabase) return
  const { error } = await supabase.from(TABLE).delete().eq('endpoint', endpoint)
  if (error) throw new Error(error.message)
  if (endpoint !== thisDevice()) return
  localStorage.removeItem(HERE)
  const registration = await navigator.serviceWorker.getRegistration(SCOPE)
  await (await registration?.pushManager.getSubscription())?.unsubscribe()
}

export const sendTest = async () => void (await api('/push/test', {}))

export const snooze = async (title: string, body: string, goalId?: string) => void (await api('/push/snooze', { title, body, goalId }))
