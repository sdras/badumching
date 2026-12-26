import type { AppData, Block, Folder, List } from './types'

/** Pages sitting in a folder that exists. */
const inFolder = (l: List, folders: Folder[]) => !!l.folderId && folders.some((f) => f.id === l.folderId)

/**
 * The sidebar's top-level rows, in order: page and folder ids from `order` that still exist, then
 * anything newer (pages first, then folders).
 */
export function sidebarOrder(data: Pick<AppData, 'lists' | 'folders' | 'order'>): string[] {
  const pages = data.lists.filter((l) => !inFolder(l, data.folders)).map((l) => l.id)
  // Archive folders have a section of their own, under the pages.
  const folders = data.folders.filter((f) => !f.archive).map((f) => f.id)
  const known = new Set([...pages, ...folders])
  const seen = new Set<string>()
  const out: string[] = []
  for (const id of data.order ?? []) {
    if (known.has(id) && !seen.has(id)) {
      seen.add(id)
      out.push(id)
    }
  }
  for (const id of [...pages, ...folders]) if (!seen.has(id)) out.push(id)
  return out
}

/**
 * "Checked off items rise to the top" (Settings › Checked off). Among sibling blocks, the to-dos in
 * `ids` that were just checked move to the top of their list, above the ones already done; ones just
 * unchecked drop to sit right under the done ones. Several at once keep their order.
 *
 * A list here is a run of consecutive to-do siblings: a heading or a note above a checklist stays
 * above it, and a checklist under a second heading keeps to itself. Nesting is a separate list.
 */
export function settleDone(blocks: Block[], ids: Set<string>): Block[] {
  if (!blocks.some((b) => ids.has(b.id))) return blocks
  const out: Block[] = []
  let i = 0
  while (i < blocks.length) {
    if (blocks[i].type !== 'todo') {
      out.push(blocks[i])
      i++
      continue
    }
    let j = i
    while (j < blocks.length && blocks[j].type === 'todo') j++
    out.push(...settleRun(blocks.slice(i, j), ids))
    i = j
  }
  return out
}

function settleRun(run: Block[], ids: Set<string>): Block[] {
  const moved = run.filter((b) => ids.has(b.id))
  if (!moved.length) return run
  const rest = run.filter((b) => !ids.has(b.id))
  const risen = moved.filter((b) => b.done)
  const dropped = moved.filter((b) => !b.done)
  let lead = 0
  while (lead < rest.length && rest[lead].done) lead++
  return [...risen, ...rest.slice(0, lead), ...dropped, ...rest.slice(lead)]
}
