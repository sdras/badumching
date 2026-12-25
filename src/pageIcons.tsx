import type { ReactNode } from 'react'
import type { PageKind } from './types'

/**
 * The page icons: the one each kind of page starts with, and the ones a page can be given instead.
 * All are drawn on a 16px grid with one 1.5px round stroke, so whichever is picked reads as part of
 * the same set in the sidebar.
 */
const dot = (cx: number, cy: number, r: number) => <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />

const GLYPHS: Record<string, ReactNode> = {
  /* ---- what each kind of page starts with ---- */
  doc: (
    <>
      <path d="M4 1.5h5.5L13 5v9.5H4z" />
      <path d="M9.5 1.5V5H13M6.5 8.5h3M6.5 11h3" />
    </>
  ),
  journal: (
    <>
      <path d="M3 2.5h8a2 2 0 0 1 2 2v9h-8a2 2 0 0 1-2-2z" />
      <path
        d="M5.5 2.5v11M8.5 6.2c.5-1 2-1 2.3.1.2.9-1.2 2-2.3 2.6-1.1-.6-2.5-1.7-2.3-2.6.3-1.1 1.8-1.1 2.3-.1z"
        fill="currentColor"
        stroke="none"
        opacity=".7"
      />
    </>
  ),
  board: (
    <>
      <rect x="1.5" y="2.5" width="3.6" height="11" rx="1" />
      <rect x="6.2" y="2.5" width="3.6" height="7.5" rx="1" />
      <rect x="10.9" y="2.5" width="3.6" height="9.5" rx="1" />
    </>
  ),
  gantt: <path strokeWidth={2.2} d="M2 4h6.5M5.5 8h8M2.5 12h5" />,
  social: (
    <>
      {dot(8, 8, 1.4)}
      <path d="M5.3 10.7a3.8 3.8 0 0 1 0-5.4M10.7 5.3a3.8 3.8 0 0 1 0 5.4M3.2 12.8a6.8 6.8 0 0 1 0-9.6M12.8 3.2a6.8 6.8 0 0 1 0 9.6" />
    </>
  ),

  /* ---- the ones to pick from ---- */
  star: <path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z" />,
  heart: <path d="M8 13.5S2 9.9 2 5.9A3.2 3.2 0 0 1 8 4.4a3.2 3.2 0 0 1 6 1.5c0 4-6 7.6-6 7.6z" />,
  flag: <path d="M3.5 14.5v-12M3.5 3h8.5l-2 3 2 3H3.5" />,
  target: (
    <>
      <circle cx="8" cy="8" r="6" />
      <circle cx="8" cy="8" r="3" />
      {dot(8, 8, 0.9)}
    </>
  ),
  check: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M5.3 8.2l1.9 1.9 3.5-4" />
    </>
  ),
  bolt: <path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z" />,
  idea: <path d="M5.8 10.5a4.3 4.3 0 1 1 4.4 0c-.4.3-.7.8-.7 1.5h-3c0-.7-.3-1.2-.7-1.5zM6.5 14.2h3" />,
  rocket: (
    <>
      <path d="M8 1.5c2.2 1.6 3.3 4 3.3 6.5v3H4.7V8c0-2.5 1.1-4.9 3.3-6.5z" />
      <path d="M4.7 8 2.5 10.5v2.5l2.2-1.5M11.3 8l2.2 2.5v2.5l-2.2-1.5M6.8 11v3M9.2 11v3" />
      {dot(8, 6, 1)}
    </>
  ),
  home: <path d="M2 7.5 8 2.5l6 5M3.5 6.5v7h9v-7M6.5 13.5v-4h3v4" />,
  work: (
    <>
      <rect x="1.5" y="4.5" width="13" height="9" rx="1.5" />
      <path d="M5.5 4.5V3a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M1.5 8.5h13" />
    </>
  ),
  people: (
    <>
      <circle cx="6" cy="5.5" r="2.3" />
      <path d="M1.8 13.5c0-2.3 1.9-4 4.2-4s4.2 1.7 4.2 4M10.5 3.4a2.3 2.3 0 0 1 0 4.3M12 9.8c1.4.6 2.3 2 2.3 3.7" />
    </>
  ),
  chat: <path d="M3.5 3h9a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-5l-3 2.5V11h-1a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />,
  mail: (
    <>
      <rect x="1.5" y="3.5" width="13" height="9" rx="1.5" />
      <path d="M2 4.5 8 9l6-4.5" />
    </>
  ),
  pencil: <path d="M2.5 13.5l.7-3 7.8-7.8a1.4 1.4 0 0 1 2 0l.3.3a1.4 1.4 0 0 1 0 2l-7.8 7.8zM9.8 3.9l2.3 2.3" />,
  book: (
    <>
      <path d="M2.5 3.2A1.2 1.2 0 0 1 3.7 2H8v11.5H3.7a1.2 1.2 0 0 1-1.2-1.2z" />
      <path d="M13.5 3.2A1.2 1.2 0 0 0 12.3 2H8v11.5h4.3a1.2 1.2 0 0 0 1.2-1.2z" />
    </>
  ),
  bookmark: <path d="M4 2.5h8V14l-4-2.8L4 14z" />,
  learn: <path d="M1.5 6 8 3l6.5 3L8 9zM4 7.5v3c1 1.2 2.5 1.8 4 1.8s3-.6 4-1.8v-3M14.5 6v4" />,
  code: <path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3 7 13" />,
  chart: <path d="M2.5 13.5h11M4.5 13.5v-4M8 13.5v-8M11.5 13.5v-6" />,
  money: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M9.8 6.3C9.5 5.6 8.8 5.3 8 5.3c-1 0-1.8.5-1.8 1.3 0 1.9 3.7.9 3.7 2.8 0 .8-.8 1.3-1.9 1.3-.9 0-1.6-.3-1.9-1M8 4.2v1.1M8 10.7v1.1" />
    </>
  ),
  shop: <path d="M3 5h10l-.7 8.6a1 1 0 0 1-1 .9H4.7a1 1 0 0 1-1-.9zM5.5 7V4.5a2.5 2.5 0 0 1 5 0V7" />,
  gift: (
    <>
      <path d="M2.5 6h11v2.5h-11zM3.5 8.5v5h9v-5M8 6v7.5" />
      <path d="M8 6C6.5 6 5 5.2 5 3.9 5 2.9 6.3 2.5 7 3.3c.5.6 1 1.7 1 2.7zM8 6c1.5 0 3-.8 3-2.1 0-1-1.3-1.4-2-.6-.5.6-1 1.7-1 2.7z" />
    </>
  ),
  camera: (
    <>
      <rect x="1.5" y="4.5" width="13" height="9" rx="1.5" />
      <path d="M5.5 4.5l1-2h3l1 2" />
      <circle cx="8" cy="9" r="2.4" />
    </>
  ),
  music: (
    <>
      <path d="M6 12V3.5l7-1.5v8.5" />
      <circle cx="4.3" cy="12" r="1.7" />
      <circle cx="11.3" cy="10.5" r="1.7" />
    </>
  ),
  travel: <path d="M14 2 1.8 7l4.7 1.8 1.8 4.7zM6.5 8.8 14 2" />,
  globe: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8h12M8 2c2 1.8 2.8 3.8 2.8 6s-.8 4.2-2.8 6c-2-1.8-2.8-3.8-2.8-6S6 3.8 8 2z" />
    </>
  ),
  place: (
    <>
      <path d="M8 14.5s4.5-4.2 4.5-7.8a4.5 4.5 0 0 0-9 0c0 3.6 4.5 7.8 4.5 7.8z" />
      <circle cx="8" cy="6.7" r="1.6" />
    </>
  ),
  leaf: <path d="M3 13c0-6 4-9.5 10.5-10-.2 6.5-3.5 10-9 9.5M2.5 14c1.5-3.5 3.8-5.8 6.5-7" />,
  sun: (
    <>
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.5V3M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
    </>
  ),
  moon: <path d="M13.5 9.5A6 6 0 1 1 6.5 2.5a4.7 4.7 0 0 0 7 7z" />,
  fitness: <path d="M1.5 8h13M4.2 4.8v6.4M11.8 4.8v6.4M2.2 6.3v3.4M13.8 6.3v3.4" />,
  coffee: <path d="M3 6h8v4a3.5 3.5 0 0 1-3.5 3.5h-1A3.5 3.5 0 0 1 3 10zM11 7h1.2a1.8 1.8 0 0 1 0 3.6H11M5.5 2v1.5M8.5 2v1.5" />,
  lock: (
    <>
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 4.5V8l2.5 1.5" />
    </>
  ),
  tag: (
    <>
      <path d="M2.5 2.5h5l6 6-5 5-6-6z" />
      {dot(5.4, 5.4, 0.9)}
    </>
  ),
  cloud: <path d="M5 13h6.5a3 3 0 0 0 .3-6A4.3 4.3 0 0 0 3.6 8.6 2.3 2.3 0 0 0 5 13z" />,
}

/** The icons a page can be given, in the order the picker shows them. */
export const PAGE_ICON_CHOICES: { id: string; label: string }[] = [
  { id: 'star', label: 'Star' },
  { id: 'heart', label: 'Heart' },
  { id: 'flag', label: 'Flag' },
  { id: 'target', label: 'Target' },
  { id: 'check', label: 'Check' },
  { id: 'bolt', label: 'Bolt' },
  { id: 'idea', label: 'Idea' },
  { id: 'rocket', label: 'Rocket' },
  { id: 'home', label: 'Home' },
  { id: 'work', label: 'Work' },
  { id: 'people', label: 'People' },
  { id: 'chat', label: 'Chat' },
  { id: 'mail', label: 'Mail' },
  { id: 'pencil', label: 'Pencil' },
  { id: 'book', label: 'Book' },
  { id: 'bookmark', label: 'Bookmark' },
  { id: 'learn', label: 'Learning' },
  { id: 'code', label: 'Code' },
  { id: 'chart', label: 'Chart' },
  { id: 'money', label: 'Money' },
  { id: 'shop', label: 'Shopping' },
  { id: 'gift', label: 'Gift' },
  { id: 'camera', label: 'Camera' },
  { id: 'music', label: 'Music' },
  { id: 'travel', label: 'Travel' },
  { id: 'globe', label: 'Globe' },
  { id: 'place', label: 'Place' },
  { id: 'leaf', label: 'Leaf' },
  { id: 'sun', label: 'Sun' },
  { id: 'moon', label: 'Moon' },
  { id: 'fitness', label: 'Fitness' },
  { id: 'coffee', label: 'Coffee' },
  { id: 'lock', label: 'Lock' },
  { id: 'clock', label: 'Clock' },
  { id: 'tag', label: 'Tag' },
  { id: 'cloud', label: 'Cloud' },
]

/** The icon a kind of page has until it is given another. */
const kindGlyph = (kind: PageKind | undefined): string =>
  kind === 'journal' || kind === 'board' || kind === 'gantt' || kind === 'social' ? kind : 'doc'

/** A page's icon: the one picked for it, or its kind's own when none was (or the pick is unknown here). */
export function PageIcon({ icon, kind, className = 'nav-icon' }: { icon?: string; kind?: PageKind; className?: string }) {
  const glyph = (icon && PAGE_ICON_CHOICES.some((c) => c.id === icon) && GLYPHS[icon]) || GLYPHS[kindGlyph(kind)]
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {glyph}
    </svg>
  )
}
