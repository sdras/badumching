import './browser'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { createClient } from '@supabase/supabase-js'
import { AppModule, type Deps } from './app.module'
import { loadConfig } from './config'
import { PlannerService } from './planner.service'
import * as webpush from 'web-push'
import type { Config } from './config'
import { PushSender } from './push'
import { SupabasePushStore } from './push.store'
import { SupabasePlannerStore } from './planner.store'

function sender(config: Config): PushSender | undefined {
  if (!config.push) return undefined
  const { secretKey, publicKey, privateKey } = config.push
  // Push services want a contact: an https address, or a mailto when running on http locally.
  const subject = config.publicUrl.startsWith('https:') ? config.publicUrl : 'mailto:push@example.com'
  webpush.setVapidDetails(subject, publicKey, privateKey)
  const db = createClient(config.supabaseUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
  return new PushSender(new SupabasePushStore(db), async (device, message) => {
    try {
      const subscription = { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }
      await webpush.sendNotification(subscription, JSON.stringify(message), { TTL: 3600, timeout: 10_000 })
      return 'sent'
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) return 'gone'
      throw e
    }
  })
}

function connect(): Deps | null {
  const config = loadConfig()
  if (!config) return null
  const auth = { persistSession: false, autoRefreshToken: false }
  const anonymous = createClient(config.supabaseUrl, config.publishableKey, { auth })
  return {
    config,
    planner: new PlannerService(),
    push: sender(config),
    storeFor: ({ userId, token }) =>
      new SupabasePlannerStore(
        createClient(config.supabaseUrl, config.publishableKey, { auth, global: { headers: { Authorization: `Bearer ${token}` } } }),
        userId,
      ),
    readClaims: async (token) => (await anonymous.auth.getClaims(token)).data?.claims ?? null,
  }
}

const deps = connect()
const app = await NestFactory.create<NestExpressApplication>(AppModule.with(deps), { logger: ['error', 'warn', 'log'] })
// Pictures pinned to a goal arrive inside the arguments.
app.useBodyParser('json', { limit: '5mb' })
app.enableShutdownHooks()
await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0')
if (deps) console.log(`MCP endpoint: ${deps.config.publicUrl}/mcp`)
else console.warn('Not configured: set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, PUBLIC_URL and TZ.')
if (deps?.push) {
  const push = deps.push
  const tick = () => void push.tick().catch((e: unknown) => console.warn(`Push check failed: ${e instanceof Error ? e.message : String(e)}`))
  setInterval(tick, 60_000)
  tick()
  console.log('Push notifications: on')
} else if (deps) console.log('Push notifications: off (set SUPABASE_SECRET_KEY, VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY)')
