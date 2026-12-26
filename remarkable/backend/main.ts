/**
 * The tablet's half of badumching. AppLoad starts it with a socket path and it serves the QML screens.
 *
 *   entry <socket>          what AppLoad runs
 *   entry --check           say whether this tablet can run and reach the planner
 *   entry --check-marker    check the pen device and its axis ranges without reading strokes
 *   entry --check-inbox     count pages and characters in the latest Inbox preview
 *   entry --send-code       email a sign-in code
 *   entry --sign-in-stdin   verify a magic link from the computer over standard input
 *   entry --sign-in <text>  sign in with the code, the emailed link, or a browser's handoff code
 */
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { DAY_KEYS, type DayKey } from '../../src/types'
import { AppLoadSocket, FRONTEND_CONNECTED } from './appload'
import { ServerClock, authProblem, connect, onRemoteSave, plannerRow, plannerLink, signInWith, storedUser } from './cloud'
import { giveUpTurn, loadConfig, plannerDisk, sessionStore, takeTurn, transcriptionKey, setTranscriptionKey } from './files'
import { addTodo, moveToDay, setDone, weekView } from './planner'
import { editPost, readInk, socialView, type PostEdit, type SocialCursor } from './social'
import { pageBook, PageSession } from './pages'
import type { Submission } from './pageBook'
import { MarkerSession, type Paper } from './marker'
import { readInbox } from './inbox'
import { openMarker } from './markerDevice'
import { transcribe, type Selection } from './transcription'
import { TabletSync } from './sync'

const FROM_SCREEN = 1
const TO_SCREEN = 101
const INK_PAGE = 102
const POST_RESULT = 103
const PAGE_FORM = 104
const PAGE_RESULT = 105
const MARKER = 106
const TRANSCRIPT = 107
const INBOX = 108
const CHECK_EVERY = 30_000
/** How long closing the app waits for the last changes to go up. They are on disk either way. */
const FLUSH_LIMIT = 8_000

const config = loadConfig()
// Days and weeks are the planner owner's, whatever zone the tablet itself is set to.
if (config) process.env.TZ = config.timeZone

const clock = new ServerClock()
const client = config ? connect(config.url, config.key, sessionStore, clock) : null
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function sendCode() {
  const { error } = await client!.auth.signInWithOtp({ email: config!.email, options: { shouldCreateUser: false } })
  if (error) throw authProblem(error)
}

async function serve(path: string) {
  // Connect first: AppLoad is waiting, and the last run may still be finishing.
  const socket = new AppLoadSocket(path)
  let sync: TabletSync | null = null
  let userId: string | null = null
  let live: ReturnType<typeof onRemoteSave> | null = null
  let ready = false
  let note = ''
  let codeSent = false
  let calendar: SocialCursor | null = null
  const pages = new PageSession()
  let conversion: AbortController | null = null
  const stopConversion = () => {
    conversion?.abort()
    conversion = null
  }
  const marker = new MarkerSession(openMarker, packet => socket.send(MARKER, JSON.stringify(packet)))

  const draw = () => {
    if (!ready) return
    const now = new Date(clock.now())
    const doc = sync?.local
    const social = doc && calendar ? socialView(doc, now, calendar) : null
    if (!social) calendar = null
    const page = doc && !social ? pages.view(doc, now) : null
    const week = doc && !social && !page ? weekView(doc, now) : null
    const screen = !config ? 'setup' : !userId ? 'sign-in' : social ? 'social' : pages.current ? 'pages' : 'week'
    const status = !sync ? '' : sync.pending ? (sync.state === 'error' ? 'Saved here, not sent yet' : 'Sending…') : sync.state === 'error' ? 'Offline' : sync.state === 'syncing' ? 'Checking…' : 'Up to date'
    socket.send(TO_SCREEN, JSON.stringify({ screen, email: config?.email ?? '', codeSent, note: note || sync?.error || '', status, week, social, page, fromPages: !!pages.current }))
  }

  const setUser = (id: string | null) => {
    if (id === userId) return
    marker.stop()
    stopConversion()
    sync?.stop()
    if (live) void client!.removeChannel(live)
    live = null
    userId = id
    if (id) pages.open()
    else pages.close()
    calendar = null
    sync = id ? new TabletSync(plannerRow(client!, id), plannerDisk(id), clock, draw) : null
    if (id) {
      note = ''
      live = onRemoteSave(client!, id, () => void sync?.check())
      void sync!.check()
    }
    draw()
  }

  const handle = async (m: {
    op?: string
    id?: string
    day?: string
    text?: string
    done?: boolean
    calendar?: SocialCursor
    post?: PostEdit
    confirmSave?: boolean
    answer?: Submission
    paper?: Paper
    selection?: Selection
    index?: number
  }) => {
    if (m.op === 'marker') {
      if (m.paper && sync?.local && (calendar || pages.current)) marker.listen(m.paper)
      else marker.stop(m.id)
      return
    }
    if (m.op === 'inbox' && m.id) {
      const preview = userId && sync?.local && (calendar || pages.current)
        ? readInbox(m.index) : { error: 'Open a planner page first.' }
      socket.send(INBOX, JSON.stringify({ id: m.id, ...preview }))
      return
    }
    if (m.op === 'stopConversion') return stopConversion()
    if (m.op === 'convert' && m.id && m.selection) {
      if (conversion) return
      const request = new AbortController()
      conversion = request
      const key = userId && sync?.local && (calendar || pages.current) ? transcriptionKey(userId) : null
      const result = await transcribe(m.selection, key, request.signal)
      if (request !== conversion) return
      conversion = null
      socket.send(TRANSCRIPT, JSON.stringify({ id: m.id, ...result }))
      return
    }
    if (m.op !== 'sync' && m.op !== 'ink') {
      marker.stop()
      stopConversion()
    }
    const day = DAY_KEYS.includes(m.day as DayKey) ? (m.day as DayKey) : null
    if (m.op === 'toggle' && m.id) sync?.edit((d) => setDone(d, m.id!, !!m.done))
    else if (m.op === 'move' && m.id && day) sync?.edit((d) => moveToDay(d, m.id!, day))
    else if (m.op === 'add' && day && m.text) sync?.edit((d) => addTodo(d, day, m.text!, randomUUID()))
    else if (m.op === 'pages' || m.op === 'back') {
      if (m.op === 'pages') pages.open(day && sync?.local ? { area: 'week', week: sync.local.week.id, day } : {})
      else if (!calendar) pages.back()
      calendar = null
      draw()
    } else if (m.op === 'pageAction' && m.id && !calendar && pages.current && sync?.local) {
      const doc = sync.local
      const book = pageBook(doc, pages.current, new Date(clock.now()))
      const form = !m.answer && book.form(m.id)
      if (form) {
        socket.send(PAGE_FORM, JSON.stringify(form))
        return
      }
      try {
        const result = book.submit(m.id, m.answer)
        if (!result.error) {
          if (result.data) sync.edit(() => result.data!)
          pages.follow(result)
          if (result.social) calendar = { listId: result.social }
        }
        socket.send(PAGE_RESULT, JSON.stringify({ error: result.error || '' }))
        draw()
      } catch (e) {
        socket.send(PAGE_RESULT, JSON.stringify({ error: 'Save failed. Your editor is still open.' }))
        throw e
      }
    } else if (m.op === 'social' || m.op === 'week') {
      if (m.op === 'week') pages.close()
      calendar = m.op === 'social' ? m.calendar ?? null : null
      draw()
    } else if (m.op === 'ink' && m.post) {
      const { id, inkId } = m.post
      const strokes = sync?.local && m.post.listId === calendar?.listId ? readInk(sync.local, m.post) : null
      socket.send(INK_PAGE, JSON.stringify({ id, inkId, strokes }))
    } else if (m.op === 'post' && m.post) {
      const post = m.post
      let saved = false
      try {
        if (calendar && post.listId === calendar.listId) {
          sync?.edit((d) => {
            const next = editPost(d, post, randomUUID())
            saved = next !== d
            // Show the destination in the same redraw as the edit, even on a crowded day.
            const destination = post.to ?? (!post.id ? post.date : '')
            if (saved && destination && calendar) calendar = { ...calendar, date: destination, tab: 'day', page: 'last' }
            return next
          })
        }
      } catch (e) {
        saved = false
        throw e
      } finally {
        // TabletSync writes to disk synchronously. Keep the sheet open on failure.
        if (m.confirmSave) socket.send(POST_RESULT, JSON.stringify(saved))
      }
    } else if (m.op === 'sync') void sync?.check()
    else if (client && (m.op === 'send-code' || m.op === 'sign-in')) {
      note = m.op === 'sign-in' ? 'Signing in…' : 'Sending…'
      draw()
      if (m.op === 'send-code') {
        await sendCode()
        codeSent = true
      } else await signInWith(client, config!.email, m.text ?? '')
      note = ''
      draw()
    }
  }

  let closing = false
  const close = async () => {
    if (closing) return
    closing = true
    stopConversion()
    marker.stop()
    await Promise.race([sync?.flush(), new Promise((r) => setTimeout(r, FLUSH_LIMIT))])
    giveUpTurn()
    process.exit(0)
  }
  process.on('SIGTERM', () => void close())

  socket.listen(
    (type, body) => {
      if (type === FRONTEND_CONNECTED) return draw()
      if (type !== FROM_SCREEN) return
      void (async () => handle(JSON.parse(body)))().catch((e: unknown) => {
        note = message(e)
        draw()
      })
    },
    () => void close(),
  )

  await takeTurn()
  if (client) {
    // Open Pages from the planner on disk: offline, supabase-js can take half a minute to say who is signed in.
    setUser(storedUser(sessionStore))
    // Deferred a tick, as supabase-js asks, so the callback never blocks the auth client.
    client.auth.onAuthStateChange((_event, session) => setTimeout(() => setUser(session?.user.id ?? storedUser(sessionStore)), 0))
  }
  ready = true
  draw()

  // Every 30 seconds, and at once after the tablet wakes: a sleeping tablet runs no timers, so a late tick means it slept.
  let last = Date.now()
  let checked = last
  setInterval(() => {
    const now = Date.now()
    if (now - last > 10_000 || now - checked >= CHECK_EVERY) {
      checked = now
      void sync?.check()
    }
    last = now
  }, 2_000)
}

/** Things to know before trusting a tablet with this; each line is one answer. */
async function check(): Promise<boolean> {
  console.log(`runtime    ok (${process.arch})`)
  if (!config || !client) {
    console.log('config     missing: run remarkable/deploy.sh from your computer')
    return false
  }
  console.log(`time zone  ${config.timeZone}, now ${new Date().toString()}`)
  const { data, error } = await client.auth.getSession()
  const user = data.session?.user
  if (!user) {
    console.log(`signed in  no${error ? ` (${error.message})` : ''}`)
    return false
  }
  console.log(`signed in  ${user.email}`)
  const at = await plannerRow(client, user.id).fetchStamp()
  console.log(at === undefined ? 'planner    none on this account yet' : `planner    last saved ${at === null ? 'at an unknown time' : new Date(at).toString()}`)
  console.log(`clock      ${clock.trusted() ? 'agrees with the server' : 'differs from the server: weeks will not roll over here until it is set'}`)
  return at !== undefined
}

const [arg, value] = process.argv.slice(2)
if (arg?.startsWith('--')) {
  try {
    if (arg === '--set-claude-key' || arg === '--remove-claude-key') {
      const id = storedUser(sessionStore)
      if (!id) throw new Error('Sign in to badumching on the tablet first.')
      const key = arg === '--set-claude-key' ? readFileSync(0, 'utf8').trim() : null
      setTranscriptionKey(id, key)
      console.log(key ? 'Key saved for this tablet account. No API call made.' : 'Key removed.')
      process.exit(0)
    }
    if (arg === '--check-inbox') {
      const result = readInbox()
      if (result.error) throw new Error(result.error)
      console.log('Inbox pages', result.count, 'Newest page', result.page, 'Characters', result.text?.length)
      process.exit(0)
    }
    if (arg === '--check-marker') {
      const pen = openMarker()
      pen.close()
      console.log('Marker ready', pen.x.max - pen.x.min, pen.y.max - pen.y.min)
      process.exit(0)
    }
    if (arg === '--check') process.exit((await check()) ? 0 : 1)
    if (!config || !client) throw new Error('No config yet: run remarkable/deploy.sh from your computer.')
    if (arg === '--send-code') {
      await sendCode()
      console.log(`Sent to ${config.email}.`)
    } else if (arg === '--sign-in-stdin' || (arg === '--sign-in' && value)) {
      const input = arg === '--sign-in-stdin' ? plannerLink(readFileSync(0, 'utf8'), config.url) : value
      await signInWith(client, config.email, input)
      console.log('Signed in.')
    } else throw new Error(`Unknown option ${arg}`)
    process.exit(0)
  } catch (e) {
    console.error(message(e))
    process.exit(1)
  }
} else if (arg) await serve(arg)
else {
  console.error('Started by AppLoad. From a terminal, try --check.')
  process.exit(1)
}
