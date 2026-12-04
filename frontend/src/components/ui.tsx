import { useEffect, useLayoutEffect, useRef } from 'react'
import { ChevronsDownUp, ChevronsUpDown } from 'lucide-react'
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'

const baseButton =
  'inline-flex items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed'

const variants = {
  primary:
    'tracked-label bg-accent text-accent-fg hover:bg-[var(--color-accent-hover)] px-4 py-2.5 text-xs font-semibold',
  secondary: 'bg-surface text-text border border-border hover:bg-surface-muted px-3.5 py-2',
  // A secondary button that is switched on: the primary colours, but the
  // secondary's border, padding and type, so toggling one changes its colour
  // and nothing else. Swapping to primary instead grew it a few pixels each
  // way and nudged everything laid out after it.
  toggled:
    'bg-accent text-accent-fg border border-accent hover:bg-[var(--color-accent-hover)] hover:border-[var(--color-accent-hover)] px-3.5 py-2',
  ghost: 'text-text-muted hover:text-text hover:bg-surface-muted px-2.5 py-1.5',
  danger: 'tracked-label bg-danger text-danger-fg hover:opacity-90 px-4 py-2.5 text-xs font-semibold',
}

export function Button({
  variant = 'secondary',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants }) {
  return (
    <button className={`${baseButton} ${variants[variant]} ${className}`} {...props}>
      {children}
    </button>
  )
}

/**
 * Note on sizing: `w-full` is baked in, and Tailwind emits `.w-full` after the
 * numeric width utilities, so a `w-*` passed through `className` loses to it no
 * matter which order the classes appear in. Set the width on a wrapper element
 * instead — `className` is still the right place for everything else.
 *
 * `compact` is the small size of the compact `Select`, for controls that sit
 * together in a card's header area rather than in a form of their own.
 */
export function Input({
  compact = false,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { compact?: boolean }) {
  const size = compact ? 'px-2 py-1 text-xs' : 'px-3 py-2 text-sm'
  return (
    <input
      {...props}
      className={`w-full rounded-md border border-border bg-surface ${size} text-text placeholder:text-text-muted outline-none focus:border-accent ${className}`}
    />
  )
}

/**
 * A native dropdown dressed like `Input`. Native rather than custom so
 * keyboard use and screen readers come for free. `compact` is the small size
 * that sits in a card header beside other controls; the full size matches an
 * `Input` and fills its row, for use in a form beside one.
 */
export function Select({
  compact = true,
  className = '',
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { compact?: boolean }) {
  const size = compact ? 'px-2 py-1 text-xs' : 'w-full px-3 py-2 text-sm'
  return (
    <select
      {...props}
      className={`rounded-md border border-border bg-surface ${size} text-text outline-none focus:border-accent ${className}`}
    />
  )
}

/**
 * Sizes a textarea to its text: never shorter than its `rows`, never with a
 * scrollbar of its own. Collapsing to `auto` first is what lets it shrink
 * again after text is deleted; the page's scroll position is put back because
 * that brief collapse can shorten the page and pull the view up with it.
 */
function fitToContent(el: HTMLTextAreaElement) {
  const { scrollX, scrollY } = window
  el.style.height = 'auto'
  // scrollHeight leaves out the borders, which border-box sizing counts.
  const borders = el.offsetHeight - el.clientHeight
  el.style.height = `${el.scrollHeight + borders}px`
  window.scrollTo(scrollX, scrollY)
}

export function Textarea({
  autoGrow = false,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  /**
   * Grow and shrink with the text instead of scrolling inside a fixed height.
   * Follows `value`, so it is for controlled textareas.
   */
  autoGrow?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  // Before paint, so a keystroke that adds a line never shows a scrollbar
  // for a frame first.
  useLayoutEffect(() => {
    if (autoGrow && ref.current) fitToContent(ref.current)
  }, [autoGrow, props.value])

  // The same text needs more lines in a narrower box, so refit when the
  // width changes, and once the web fonts are in, since they set the line
  // height the first fit measured. Height changes are ignored: the fit itself
  // causes them. The refit waits a frame because resizing an element from
  // inside its own ResizeObserver callback trips the browser's loop warning.
  useEffect(() => {
    const el = ref.current
    if (!autoGrow || !el) return
    let width = el.offsetWidth
    let frame = 0
    const observer = new ResizeObserver(() => {
      if (el.offsetWidth === width) return
      width = el.offsetWidth
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => fitToContent(el))
    })
    observer.observe(el)
    let live = true
    document.fonts?.ready.then(() => live && fitToContent(el))
    return () => {
      live = false
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [autoGrow])

  return (
    <textarea
      {...props}
      ref={ref}
      className={`w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-text placeholder:text-text-muted outline-none focus:border-accent ${autoGrow ? 'resize-none overflow-hidden' : ''} ${props.className ?? ''}`}
    />
  )
}

/**
 * "Expand all" and "Collapse all" for a list of things that fold, given the
 * ids of everything that can fold and of what is folded now. Each button is
 * disabled when there is nothing for it to do. `folded` may name things no
 * longer on the page (a deleted field, say); only `ids` are counted.
 */
export function FoldAllButtons<Id extends string | number>({
  ids,
  folded,
  onChange,
}: {
  ids: readonly Id[]
  folded: readonly Id[]
  onChange: (folded: Id[]) => void
}) {
  const isFolded = (id: Id) => folded.includes(id)
  return (
    <span className="flex items-center gap-1">
      <Button
        variant="ghost"
        className="!px-2 !py-1 text-xs"
        disabled={!ids.some(isFolded)}
        onClick={() => onChange([])}
      >
        <ChevronsUpDown size={14} /> Expand all
      </Button>
      <Button
        variant="ghost"
        className="!px-2 !py-1 text-xs"
        disabled={ids.every(isFolded)}
        onClick={() => onChange([...ids])}
      >
        <ChevronsDownUp size={14} /> Collapse all
      </Button>
    </span>
  )
}

export function Card({
  children,
  className = '',
  title,
}: {
  children: ReactNode
  className?: string
  /** Native tooltip, for a card whose contents need a word of explanation. */
  title?: string
}) {
  return (
    <div className={`rounded-lg border border-border bg-surface ${className}`} title={title}>
      {children}
    </div>
  )
}

export function Badge({
  children,
  tone = 'default',
}: {
  children: ReactNode
  tone?: 'default' | 'accent' | 'warning'
}) {
  const tones = {
    default: 'bg-surface-muted text-text-muted',
    accent: 'bg-accent/10 text-accent',
    warning: 'bg-danger/10 text-danger',
  }
  const toneClass = tones[tone]
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${toneClass}`}>
      {children}
    </span>
  )
}

export function Spinner({ className = '' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  )
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border py-16 text-center">
      <p className="font-serif text-lg text-text">{title}</p>
      {description && <p className="max-w-sm text-sm text-text-muted">{description}</p>}
      {action}
    </div>
  )
}

/**
 * Small tracked-uppercase caption: a stat tile's name, an inline label beside
 * a control, a page eyebrow. For the title *of* a section use SectionHeading —
 * the two were previously the same component, which is why identical-looking
 * headings had different weights and spacing.
 */
export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`tracked-label text-xs text-text-muted ${className}`}>{children}</p>
}

/** Spacing between a section heading and its content, in one place. */
export const SECTION_HEADING_GAP = 'mb-3'

/**
 * The title of a section inside a card. One weight, one colour, one gap below
 * it, everywhere — pass `as` when the heading should also be a landmark for
 * assistive tech rather than plain emphasis.
 */
export function SectionHeading({
  children,
  as: Tag = 'p',
  className = '',
}: {
  children: ReactNode
  // `span` is for headings already wrapped in a heading element or a button.
  as?: 'p' | 'span' | 'h2' | 'h3'
  className?: string
}) {
  return (
    <Tag
      className={`tracked-label flex items-center gap-1.5 text-xs font-semibold text-text ${className}`}
    >
      {children}
    </Tag>
  )
}

/** Numbered circular badge, echoing the pastel step markers in the reference design. */
export function StepBadge({ n, tone = 'a' }: { n: number; tone?: 'a' | 'b' | 'c' }) {
  const tones = {
    a: 'bg-[#c7d3c2] text-[#2f3d2a]',
    b: 'bg-[#c3d0e0] text-[#26364a]',
    c: 'bg-[#e3d5b0] text-[#4a3d1f]',
  }
  return (
    <span
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${tones[tone]}`}
    >
      {n}
    </span>
  )
}
