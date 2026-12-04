import type { PaperListItem } from './types'

/**
 * The order papers are worked through in the workspace: the tiles, the
 * previous/next buttons and arrow keys, "Paper N of M" and Go to #. A way of
 * looking at the review, not part of it, so it never reaches the backend.
 */
export type PaperOrder = 'added' | 'year-asc' | 'year-desc'

export const PAPER_ORDERS: { value: PaperOrder; label: string }[] = [
  { value: 'added', label: 'Order added' },
  { value: 'year-asc', label: 'Year, oldest first' },
  { value: 'year-desc', label: 'Year, newest first' },
]

/** Guards a value read back from storage, which may predate an option. */
export function isPaperOrder(value: unknown): value is PaperOrder {
  return PAPER_ORDERS.some((order) => order.value === value)
}

/**
 * Papers in the given order, as a new array. Papers without a year go last
 * whichever way years run -- an unknown year is neither old nor new -- and
 * ties keep the order the papers were added in, so the sort is the same on
 * every visit.
 */
export function sortPapers(papers: PaperListItem[], order: PaperOrder): PaperListItem[] {
  const byAdded = (a: PaperListItem, b: PaperListItem) => a.order_index - b.order_index
  if (order === 'added') return [...papers].sort(byAdded)
  const direction = order === 'year-asc' ? 1 : -1
  return [...papers].sort((a, b) => {
    if (a.year === null || b.year === null) {
      if (a.year === b.year) return byAdded(a, b)
      return a.year === null ? 1 : -1
    }
    return (a.year - b.year) * direction || byAdded(a, b)
  })
}
