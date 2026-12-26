import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { notebookText } from './notebookText'
import { MAX_TEXT } from './pageBook'

const library = '/home/root/.local/share/remarkable/xochitl'
const title = 'Badumching Inbox'
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const unreadable = 'Couldn’t read the notebook. Close it in reMarkable, then tap Refresh.'

type Metadata = {
  visibleName: string; type: string; parent?: string; trashed?: boolean; deleted?: boolean
}
type Page = { id: string; idx?: { value: string }; deleted?: boolean | { value: boolean | number | string } }
type Content = { fileType: string; cPages?: { pages: Page[] }; pages?: string[] }
type Preview = { error?: string; text?: string; count?: number; index?: number; page?: number }

function json<T>(file: string, max: number): T {
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > max) throw new Error('Invalid metadata')
  return JSON.parse(readFileSync(file, 'utf8'))
}

function findInbox(dir: string) {
  const names = new Map<string, Metadata>()
  // Titles live in .metadata files. Never open another document's .content or .rm files.
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.metadata')) continue
    const id = file.slice(0, -'.metadata'.length)
    if (!uuid.test(id)) continue
    try {
      const meta = json<Metadata>(join(dir, file), 256 * 1024)
      if (meta && !meta.deleted && !meta.trashed && meta.parent !== 'trash') names.set(id, meta)
    } catch { /* skip incomplete metadata during sync */ }
  }
  const matches: string[] = []
  for (const [id, meta] of names) {
    if (meta.visibleName !== title || meta.type !== 'DocumentType') continue
    let parent = meta.parent
    const seen = new Set<string>()
    while (parent && !seen.has(parent)) {
      const folder = names.get(parent)
      if (folder?.type !== 'CollectionType') break
      seen.add(parent)
      parent = folder.parent
    }
    if (!parent) matches.push(id)
  }
  return matches
}

function livePages(content: Content): string[] {
  if (!content.cPages) return content.pages ?? []
  const pages = content.cPages.pages.filter(p => {
    const deleted = typeof p.deleted === 'object' ? p.deleted?.value : p.deleted
    return deleted === undefined || deleted === false || deleted === 0 || deleted === '0'
  })
  if (pages.every(p => typeof p.idx?.value === 'string')) {
    pages.sort((a, b) => a.idx!.value < b.idx!.value ? -1 : a.idx!.value > b.idx!.value ? 1 : 0)
  }
  return pages.map(p => p.id)
}

// Only the ordinal comes from the screen. Resolve it afresh against the live notebook
// index on each tap so renaming, moving to Trash or deleting a page revokes access.
export function readInbox(index = 0, dir = library): Preview {
  try {
    const matches = findInbox(dir)
    if (!matches.length) return { error: 'Create a reMarkable notebook named “Badumching Inbox” and choose the blank template.' }
    if (matches.length > 1) return { error: 'Several documents are named “Badumching Inbox”. Give only one notebook this name.' }
    const path = join(dir, matches[0])
    const content = json<Content>(path + '.content', 8 * 1024 * 1024)
    if (content.fileType !== 'notebook') return { error: 'Use a regular reMarkable notebook named “Badumching Inbox”.' }
    const ids = livePages(content)
    if (!ids.length) return { error: 'Add a page to Badumching Inbox and close the notebook.' }
    if (ids.length > 10000 || !ids.every(id => typeof id === 'string' && uuid.test(id))) return { error: unreadable }
    const folder = lstatSync(path, { throwIfNoEntry: false })
    if (folder && !folder.isDirectory()) return { error: unreadable }
    const pages = ids.map((id, i) => {
      const file = join(path, id + '.rm')
      const stat = lstatSync(file, { throwIfNoEntry: false })
      return { file, stat, page: i + 1, time: stat?.mtimeMs ?? 0 }
    }).sort((a, b) => b.time - a.time || b.page - a.page)
    if (!Number.isSafeInteger(index) || index < 0 || index >= pages.length) return { error: 'The notebook changed. Tap Refresh.' }
    const { file, stat, page } = pages[index]
    const preview = { index, count: pages.length, page }
    if (!stat) return { ...preview, text: '' }
    if (!stat.isFile() || stat.size > 16 * 1024 * 1024) return { ...preview, error: 'Use a smaller, plain notebook page.' }
    try {
      const text = notebookText(readFileSync(file))
      if (text.length > MAX_TEXT) return { ...preview, error: 'More than 10,000 characters. Split this text across notebook pages.' }
      return { ...preview, text }
    } catch {
      return { ...preview, error: 'Can’t read this page. Close the notebook and refresh, or try a new notebook page.' }
    }
  } catch {
    return { error: unreadable }
  }
}
