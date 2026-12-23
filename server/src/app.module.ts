import 'reflect-metadata'
import { All, Controller, Get, Inject, Module, Post, Req, Res, type DynamicModule } from '@nestjs/common'
import type { Request, Response } from 'express'
import { sessionUser, signedIn, type Caller, type ReadClaims } from './auth'
import type { Config } from './config'
import { handleMcp } from './mcp'
import { PlannerService } from './planner.service'
import type { PlannerStore } from './planner.store'
import type { PushSender } from './push'

export interface Deps {
  config: Config
  planner: PlannerService
  readClaims: ReadClaims
  storeFor: (caller: Caller) => PlannerStore
  push?: PushSender
}

const DEPS = Symbol('deps')

@Controller()
class McpController {
  constructor(@Inject(DEPS) private readonly deps: Deps | null) {}

  @Get('health')
  health() {
    return { ok: true, configured: this.deps !== null }
  }

  /** Tells a client which authorization server signs people in (RFC 9728). */
  @Get(['.well-known/oauth-protected-resource', '.well-known/oauth-protected-resource/mcp'])
  metadata(@Res() res: Response) {
    if (!this.deps) return void res.status(503).json({ error: 'not configured' })
    const { publicUrl, supabaseUrl } = this.deps.config
    res.json({ resource: `${publicUrl}/mcp`, authorization_servers: [`${supabaseUrl}/auth/v1`], bearer_methods_supported: ['header'] })
  }

  @All('mcp')
  async mcp(@Req() req: Request, @Res() res: Response) {
    if (!this.deps) return void res.status(503).json({ error: 'The server is not configured yet.' })
    const { config, planner, readClaims, storeFor } = this.deps
    const caller = await signedIn(req.headers.authorization, readClaims, config.supabaseUrl)
    if (!caller) {
      res.setHeader('WWW-Authenticate', `Bearer resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource/mcp"`)
      return void res.status(401).json({ error: 'Sign in required.' })
    }
    if (req.method !== 'POST') return void res.status(405).setHeader('Allow', 'POST').end()
    await handleMcp(planner, storeFor(caller), req, res, req.body)
  }

  @Get('push/key')
  key(@Res() res: Response) {
    const key = this.deps?.config.push?.publicKey
    if (!key) return void res.status(503).json({ error: 'Push notifications are not set up.' })
    res.json({ key })
  }

  @Post('push/test')
  async test(@Req() req: Request, @Res() res: Response) {
    const user = await this.pushUser(req, res)
    if (!user) return
    const sent = await user.push.send(user.id, { title: '🎉 It works', body: 'This is how badumching will reach you.', tag: 'test', url: '/' })
    res.status(200).json({ sent })
  }

  @Post('push/snooze')
  async snooze(@Req() req: Request, @Res() res: Response) {
    const user = await this.pushUser(req, res)
    if (!user) return
    const { title, body, goalId } = (req.body ?? {}) as Record<string, unknown>
    if (typeof title !== 'string' || typeof body !== 'string') return void res.status(400).json({ error: 'title and body are needed.' })
    await user.push.snooze(user.id, title.slice(0, 120), body.slice(0, 240), typeof goalId === 'string' ? goalId : undefined)
    res.status(200).json({ ok: true })
  }

  /** The signed-in caller of a push route, having answered the request when there is none. */
  private async pushUser(req: Request, res: Response) {
    const { deps } = this
    if (!deps?.push) return void res.status(503).json({ error: 'Push notifications are not set up.' })
    const id = await sessionUser(req.headers.authorization, deps.readClaims, deps.config.supabaseUrl)
    if (!id) return void res.status(401).json({ error: 'Sign in required.' })
    return { id, push: deps.push }
  }
}

@Module({})
export class AppModule {
  static with(deps: Deps | null): DynamicModule {
    return { module: AppModule, controllers: [McpController], providers: [{ provide: DEPS, useValue: deps }] }
  }
}
