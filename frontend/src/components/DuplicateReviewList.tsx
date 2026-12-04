import type { ImportPreviewRow } from '../types'

/**
 * Past this many rows the list starts at half the window instead of growing
 * to fit, and scrolls; a short import shows in full.
 */
const ROWS_BEFORE_SCROLLING = 8

/**
 * Every row of an import preview, with a box to bring it in or leave it out.
 * Taller than it used to be, and stretchable by its corner, since an import
 * of hundreds of rows in a box a few rows high made finding anything in it a
 * chore.
 */
export default function DuplicateReviewList({
  rows,
  actions,
  onToggle,
}: {
  rows: ImportPreviewRow[]
  actions: Record<number, 'add' | 'skip'>
  onToggle: (rowIndex: number, checked: boolean) => void
}) {
  const long = rows.length > ROWS_BEFORE_SCROLLING
  return (
    <div
      className={`flex min-h-24 max-h-[85vh] resize-y flex-col gap-1.5 overflow-y-auto rounded-md border border-border p-2 ${
        long ? 'h-[50vh]' : ''
      }`}
    >
      {rows.map((row) => {
        const checked = (actions[row.row_index] ?? row.default_action) === 'add'
        return (
          <label
            key={row.row_index}
            className={`flex items-start gap-2 rounded px-2 py-1.5 text-sm ${row.is_duplicate ? 'bg-danger/5' : ''}`}
          >
            <input
              type="checkbox"
              className="mt-1"
              checked={checked}
              onChange={(e) => onToggle(row.row_index, e.target.checked)}
            />
            <span>
              <span className="text-text">{row.title}</span>
              {row.is_duplicate && (
                <span className="ml-2 text-xs text-danger">
                  duplicate ({row.duplicate_reason === 'doi' ? 'same DOI' : 'same title'}) of "
                  {row.matched_title}"
                </span>
              )}
            </span>
          </label>
        )
      })}
    </div>
  )
}
