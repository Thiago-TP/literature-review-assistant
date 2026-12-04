import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { ChevronsLeftRight } from 'lucide-react'
import { usePersistentState } from '../hooks/usePersistentState'

/**
 * The side column's share of the row: where it starts, and the range a drag
 * can take it to. Shares rather than pixels so a layout set on one screen
 * keeps its proportions on another. The main column gets everything else, so
 * these bound it too: from half the row to four-fifths of it.
 */
const DEFAULT_SHARE = 1 / 3
const MIN_SHARE = 0.2
const MAX_SHARE = 0.5
/**
 * Below this the field manager's rows -- a tag, its weight box and three
 * buttons -- no longer fit, which a fifth of a smaller screen falls short of.
 * So on such a screen the floor is this width rather than the share.
 */
const MIN_SIDE_PX = 288
/** How far one arrow key press moves the divider. */
const KEY_STEP = 0.02

const percent = (share: number) => Math.round(share * 100)

/**
 * Two columns with a draggable divider between them, side by side from the
 * `lg` breakpoint and stacked below it, where the side column's floor would
 * leave the main one too little room.
 *
 * The divider also works from the keyboard (arrows, Home and End once
 * focused), and a double-click or Enter puts it back where it started. Its
 * position is a display preference, remembered in this browser under
 * `storageKey`.
 */
export default function ResizableColumns({
  main,
  side,
  sideLabel,
  storageKey,
}: {
  main: ReactNode
  side: ReactNode
  /** What the side column holds, for the divider's accessible name. */
  sideLabel: string
  storageKey: string
}) {
  const [stored, setStored] = usePersistentState<number>(storageKey, DEFAULT_SHARE)
  const rowRef = useRef<HTMLDivElement>(null)

  // The row's width, for turning the pixel floor into a share. Measured
  // before paint so the first frame already respects it.
  const [rowWidth, setRowWidth] = useState(0)
  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return
    const measure = () => setRowWidth(row.getBoundingClientRect().width)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => observer.disconnect()
  }, [])
  const minShare = rowWidth > 0 ? Math.min(MAX_SHARE, Math.max(MIN_SHARE, MIN_SIDE_PX / rowWidth)) : MIN_SHARE
  const clamp = (value: number) => Math.min(MAX_SHARE, Math.max(minShare, value))

  // Storage is only ever written here, but guard it anyway: a hand-edited or
  // stale value should cost a reset, not a broken layout. The stored value is
  // left as it is when a narrower window clamps it, so it comes back on a
  // wider one.
  const share = clamp(typeof stored === 'number' && Number.isFinite(stored) ? stored : DEFAULT_SHARE)
  const drag = useRef<{ startX: number; startShare: number; width: number } | null>(null)
  const [dragging, setDragging] = useState(false)

  // While dragging, the whole page shows the resize cursor and nothing on it
  // can be selected. Without the second, sweeping across the abstract with
  // the highlighter on would select text along the way.
  useEffect(() => {
    if (!dragging) return
    const { cursor, userSelect } = document.body.style
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    return () => {
      document.body.style.cursor = cursor
      document.body.style.userSelect = userSelect
    }
  }, [dragging])

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !rowRef.current) return
    event.preventDefault()
    // Captured, so the drag keeps going over the text and the release lands
    // here, not on whatever is under the pointer -- the abstract included,
    // which turns a mouse-up into a highlight while the highlighter is on.
    event.currentTarget.setPointerCapture(event.pointerId)
    // Measured from where the drag starts rather than from the divider's
    // position, so the divider never jumps to centre itself on the pointer.
    drag.current = {
      startX: event.clientX,
      startShare: share,
      width: rowRef.current.getBoundingClientRect().width,
    }
    setDragging(true)
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current
    if (!current || current.width === 0) return
    // The side column is on the right: moving left widens it.
    setStored(clamp(current.startShare + (current.startX - event.clientX) / current.width))
  }

  function endDrag() {
    drag.current = null
    setDragging(false)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next: Record<string, number> = {
      ArrowLeft: share + KEY_STEP,
      ArrowRight: share - KEY_STEP,
      Home: minShare,
      End: MAX_SHARE,
      Enter: DEFAULT_SHARE,
    }
    if (!(event.key in next)) return
    // Marks the key as used, which is what tells the workspace's own arrow
    // key handler to leave the current paper alone.
    event.preventDefault()
    setStored(clamp(next[event.key]))
  }

  return (
    <div
      ref={rowRef}
      className="flex flex-col gap-6 lg:grid lg:gap-0"
      // The exact share, not the rounded one the divider announces: rounding
      // here would make the column move in jumps of a percent of the row.
      style={{ gridTemplateColumns: `minmax(0, 1fr) 1.5rem ${share * 100}%` }}
    >
      <div className="flex min-w-0 flex-col gap-6">{main}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize the ${sideLabel} column`}
        aria-valuenow={percent(share)}
        aria-valuemin={percent(minShare)}
        aria-valuemax={percent(MAX_SHARE)}
        aria-valuetext={`${sideLabel} column at ${percent(share)}% of the width`}
        tabIndex={0}
        title="Drag to resize the columns. Double-click to reset."
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
        onKeyDown={handleKeyDown}
        onDoubleClick={() => setStored(DEFAULT_SHARE)}
        className="group relative hidden cursor-col-resize touch-none outline-none lg:block"
      >
        {/* A hairline the full height of the row, shown while it is in use. */}
        <span
          aria-hidden="true"
          className={`absolute inset-y-0 left-1/2 w-px -translate-x-1/2 transition-colors ${
            dragging ? 'bg-accent' : 'bg-transparent group-hover:bg-border group-focus-visible:bg-accent'
          }`}
        />
        {/* The grip: a chip on the line with chevrons pointing both ways,
            the sideways twin of the Expand all icon and of the resize
            cursor. Chevrons elsewhere in the app are clicked to fold
            things, so this one is made to read as a handle rather than a
            button: it sits on the divider, stays muted until the divider
            is in use, and the cursor turns to the resize arrows over it.
            Kept in view while the columns scroll past: the row can be far
            taller than the window, and a grip at its true middle would be
            off screen more often than not. */}
        <span
          aria-hidden="true"
          className={`sticky top-[45vh] mx-auto flex h-7 w-5 items-center justify-center rounded-md border shadow-sm transition-colors ${
            dragging
              ? 'border-accent bg-accent text-accent-fg'
              : 'border-border bg-surface text-text-muted group-hover:border-accent group-hover:text-accent group-focus-visible:border-accent group-focus-visible:text-accent'
          }`}
        >
          <ChevronsLeftRight size={14} strokeWidth={2.25} />
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-6">{side}</div>
    </div>
  )
}
