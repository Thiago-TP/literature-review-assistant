import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { GripVertical } from 'lucide-react'

/** What an item is known by: a field's or tag's id, or a paper group's key. */
type ItemId = number | string

/** Everything a drag needs, measured once when it starts. */
type Drag = {
  pointerId: number
  id: ItemId
  /** The order the items were in, as `itemsKey` gives it. */
  basis: string
  /** The other items, in their order when the drag began. */
  others: ItemId[]
  heights: Map<ItemId, number>
  /** The list's top and the gap between items, in page coordinates. */
  listTop: number
  gap: number
  /** How far below the dragged item's top it was picked up. */
  grabOffset: number
  /** The order as it stands, for the drop. */
  order: ItemId[]
}

/** The item ids as one string: the same order gives the same key. */
const itemsKey = (items: { id: ItemId }[]) => items.map((item) => item.id).join(',')

/**
 * A list whose items can be put in any order, by dragging a grip or, with the
 * grip focused, by the up and down arrow keys. `children` draws each item and
 * is handed the grip to place where it fits, and whether this is the item
 * being dragged, to mark it in the accent colour the way focus is marked --
 * not greyed out, which in this app means disabled. A list of one gets no grip.
 *
 * Items move into place as the pointer goes rather than once it is let go, so
 * the drop is never a surprise. Where the dragged item goes is worked out from
 * the heights measured when the drag began, not from the page as it reflows
 * mid-drag: rows of different heights -- an expanded field beside folded ones
 * -- would otherwise trade places back and forth under a still pointer.
 *
 * The new order is handed to `onReorder` on the drop and kept on screen until
 * `items` changes, which is what saving it does.
 */
export default function Sortable<T extends { id: ItemId }>({
  items,
  label,
  onReorder,
  className = '',
  gripSize = 14,
  children,
}: {
  items: T[]
  /** What an item is called, for its grip's accessible name. */
  label: (item: T) => string
  onReorder: (ids: T['id'][]) => void
  className?: string
  gripSize?: number
  children: (item: T, grip: ReactNode, dragging: boolean) => ReactNode
}) {
  const itemRefs = useRef(new Map<ItemId, HTMLElement>())
  const gripRefs = useRef(new Map<ItemId, HTMLButtonElement>())
  const drag = useRef<Drag | null>(null)
  const [draggingId, setDraggingId] = useState<ItemId | null>(null)
  const [preview, setPreview] = useState<{ order: ItemId[]; basis: string } | null>(null)
  const [refocus, setRefocus] = useState<ItemId | null>(null)

  // The order on screen is the preview while it is for the items as they
  // are. Once they change -- saved in the new order, or back in the old one
  // because saving failed -- they are the truth again.
  const basis = itemsKey(items)
  useEffect(() => {
    if (!drag.current) setPreview(null)
  }, [basis])
  const byId = new Map(items.map((item) => [item.id, item]))
  const shown =
    preview && preview.basis === basis ? preview.order.flatMap((id) => byId.get(id) ?? []) : items

  // What the drag listeners below read when they fire, which can be several
  // renders after they were added.
  const latest = useRef({ basis, onReorder })
  useEffect(() => {
    latest.current = { basis, onReorder }
  })

  // A drag is followed on the window rather than through pointer capture on
  // the grip. Showing the new order moves items in the DOM, and when the item
  // moved is the one being dragged, the browser drops the capture with it --
  // which left a downward drag stuck after its first step.
  useEffect(() => {
    if (draggingId === null) return
    // The page shows the grabbing hand and selects nothing meanwhile.
    const { cursor, userSelect } = document.body.style
    document.body.style.cursor = 'grabbing'
    document.body.style.userSelect = 'none'

    function move(event: globalThis.PointerEvent) {
      const current = drag.current
      if (!current || event.pointerId !== current.pointerId) return
      // Where the dragged item's top would be if it followed the pointer, in
      // page coordinates so scrolling mid-drag does not throw it off.
      const wanted = event.pageY - current.grabOffset
      // The slot whose top is nearest that, laying the others out around it.
      let best = 0
      let bestDistance = Infinity
      let top = current.listTop
      for (let slot = 0; slot <= current.others.length; slot++) {
        const distance = Math.abs(top - wanted)
        if (distance < bestDistance) {
          best = slot
          bestDistance = distance
        }
        if (slot < current.others.length) top += current.heights.get(current.others[slot])! + current.gap
      }
      const order = [...current.others.slice(0, best), current.id, ...current.others.slice(best)]
      if (order.join(',') === current.order.join(',')) return
      current.order = order
      setPreview({ order, basis: current.basis })
    }

    function finish(keep: boolean) {
      const current = drag.current
      if (!current) return
      drag.current = null
      setDraggingId(null)
      const moved = current.order.join(',') !== current.basis
      // Dropped on a list that changed under the drag: its order is stale.
      if (keep && moved && current.basis === latest.current.basis) {
        setPreview({ order: current.order, basis: current.basis })
        // Every id in the order came from `items`, so it is of their kind.
        latest.current.onReorder(current.order as T['id'][])
      } else {
        setPreview(null)
      }
    }

    const drop = (event: globalThis.PointerEvent) => {
      if (event.pointerId === drag.current?.pointerId) finish(true)
    }
    const cancel = () => finish(false)
    // Escape puts everything back where it was.
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      cancel()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', escape)
    // Released outside the window, the drop may never arrive.
    window.addEventListener('blur', cancel)
    return () => {
      document.body.style.cursor = cursor
      document.body.style.userSelect = userSelect
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('blur', cancel)
    }
  }, [draggingId])

  // A grip moved by the keyboard keeps the focus, wherever its item went.
  useEffect(() => {
    if (refocus === null) return
    gripRefs.current.get(refocus)?.focus()
    setRefocus(null)
  }, [refocus])

  function startDrag(event: PointerEvent<HTMLButtonElement>, id: ItemId) {
    if (event.button !== 0 || drag.current) return
    event.preventDefault()
    const ids = items.map((item) => item.id)
    const rects = ids.map((itemId) => itemRefs.current.get(itemId)!.getBoundingClientRect())
    drag.current = {
      pointerId: event.pointerId,
      id,
      basis,
      others: ids.filter((itemId) => itemId !== id),
      heights: new Map(ids.map((itemId, index) => [itemId, rects[index].height])),
      listTop: rects[0].top + window.scrollY,
      gap: rects.length > 1 ? rects[1].top - rects[0].bottom : 0,
      grabOffset: event.clientY - rects[ids.indexOf(id)].top,
      order: ids,
    }
    setDraggingId(id)
    setPreview({ order: ids, basis })
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, id: ItemId) {
    if (drag.current) return
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (step === 0) return
    event.preventDefault()
    const ids = shown.map((item) => item.id)
    const from = ids.indexOf(id)
    const to = from + step
    if (to < 0 || to >= ids.length) return
    ids.splice(from, 1)
    ids.splice(to, 0, id)
    setPreview({ order: ids, basis })
    setRefocus(id)
    onReorder(ids)
  }

  return (
    <div className={className}>
      {shown.map((item) => {
        const grip =
          items.length > 1 ? (
            <button
              type="button"
              ref={(element) => {
                if (element) gripRefs.current.set(item.id, element)
                else gripRefs.current.delete(item.id)
              }}
              aria-label={`Move ${label(item)}`}
              title="Drag to move, or use the up and down arrow keys"
              onPointerDown={(event) => startDrag(event, item.id)}
              onKeyDown={(event) => handleKeyDown(event, item.id)}
              // Held, the grip stays accent even with the pointer over it,
              // which it usually is, travelling with its item.
              className={`shrink-0 cursor-grab touch-none rounded focus-visible:text-accent ${
                draggingId === item.id ? 'text-accent' : 'text-text-muted hover:text-text'
              }`}
            >
              <GripVertical size={gripSize} aria-hidden="true" />
            </button>
          ) : null
        return (
          <div
            key={item.id}
            ref={(element) => {
              if (element) itemRefs.current.set(item.id, element)
              else itemRefs.current.delete(item.id)
            }}
          >
            {children(item, grip, draggingId === item.id)}
          </div>
        )
      })}
    </div>
  )
}
