import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import type { List } from '../types'
import { PAGE_ICON_CHOICES, PageIcon } from '../pageIcons'

/** The page's icon as a button in its header; pressing it opens the icons to pick from. */
export function IconPicker({ list }: { list: List }) {
  const setPageIcon = useStore((s) => s.setPageIcon)
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)

  // Folds on a press elsewhere or Escape.
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  const pick = (icon: string | undefined) => {
    setPageIcon(list.id, icon)
    setOpen(false)
  }
  const current = PAGE_ICON_CHOICES.some((c) => c.id === list.icon) ? list.icon : undefined

  return (
    <div className="icon-pick" ref={wrap}>
      <button
        className={'ghost-btn subtle icon-pick-btn' + (open ? ' open' : '')}
        aria-haspopup="true"
        aria-expanded={open}
        title="The icon this page has in the sidebar"
        onClick={() => setOpen((o) => !o)}
      >
        <PageIcon icon={list.icon} kind={list.kind} className="icon-pick-glyph" />
        Icon
      </button>
      {open && (
        <div className="icon-pick-menu" role="group" aria-label="Page icon">
          <button className={'icon-pick-default' + (current ? '' : ' sel')} aria-pressed={!current} onClick={() => pick(undefined)}>
            <PageIcon kind={list.kind} className="icon-pick-glyph" />
            Default
          </button>
          <div className="icon-pick-grid">
            {PAGE_ICON_CHOICES.map((c) => (
              <button
                key={c.id}
                className={'icon-pick-cell' + (current === c.id ? ' sel' : '')}
                title={c.label}
                aria-label={c.label}
                aria-pressed={current === c.id}
                onClick={() => pick(c.id)}
              >
                <PageIcon icon={c.id} className="icon-pick-glyph" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
