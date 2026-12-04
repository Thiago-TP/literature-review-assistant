import type { ReactNode } from 'react'
import Modal from './Modal'
import { Button } from './ui'
import type { ImportPreviewRow } from '../types'

/** A paper's details as the comparison shows them, one per line. */
function Details({
  heading,
  title,
  authors,
  year,
  source,
  doi,
}: {
  heading: ReactNode
  title: string | null
  authors: string | null
  year: number | null
  source?: string | null
  doi: string | null
}) {
  const yearAndSource = [year, source].filter(Boolean).join(' · ')
  return (
    <div className="min-w-0">
      <p className="tracked-label mb-1 text-[10px] font-semibold text-text-muted">{heading}</p>
      <p className="text-sm text-text">{title}</p>
      {authors && <p className="text-xs text-text-muted">{authors}</p>}
      {yearAndSource && <p className="text-xs text-text-muted">{yearAndSource}</p>}
      <p className="break-all text-xs text-text-muted">{doi ?? 'No DOI'}</p>
    </div>
  )
}

/**
 * The rows of an import that look like papers already in the review, each
 * beside what it matches, to choose which come in anyway. Opened over the
 * import preview, where a duplicate count alone left the reviewer scrolling
 * the whole file to find them.
 *
 * A row that repeats an earlier row of the same file has no paper to show,
 * only the earlier row's title.
 */
export default function PossibleDuplicatesModal({
  rows,
  actions,
  onToggle,
  onSetAll,
  onClose,
}: {
  /** The duplicate rows only. */
  rows: ImportPreviewRow[]
  actions: Record<number, 'add' | 'skip'>
  onToggle: (rowIndex: number, checked: boolean) => void
  onSetAll: (action: 'add' | 'skip') => void
  onClose: () => void
}) {
  const importing = rows.filter((row) => (actions[row.row_index] ?? row.default_action) === 'add').length
  return (
    <Modal title={`Possible duplicates (${rows.length})`} onClose={onClose} wide>
      <p className="mb-3 text-sm text-text-muted">
        These rows match a paper already in the review, or an earlier row of this file, by DOI or
        by title. They are left out unless you tick them. A shared title alone can be a preprint
        and its published version, so compare the details.
      </p>
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-text-muted">
        <span>
          {importing} of {rows.length} will be imported
        </span>
        <span className="flex gap-1">
          <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => onSetAll('add')}>
            Import all
          </Button>
          <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => onSetAll('skip')}>
            Skip all
          </Button>
        </span>
      </div>
      <div className="flex max-h-[60vh] min-h-24 resize-y flex-col gap-2 overflow-y-auto rounded-md border border-border p-2">
        {rows.map((row) => {
          const checked = (actions[row.row_index] ?? row.default_action) === 'add'
          const inFile = row.matched_paper_id === -1
          const how = row.duplicate_reason === 'doi' ? 'same DOI' : 'same title'
          return (
            <div
              key={row.row_index}
              className={`rounded-md border p-3 ${checked ? 'border-accent' : 'border-border'}`}
            >
              <label className="mb-2 flex items-center gap-2 text-sm text-text">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => onToggle(row.row_index, e.target.checked)}
                />
                Import anyway
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Details
                  heading="In the file"
                  title={row.title}
                  authors={row.authors}
                  year={row.year}
                  source={row.source_title}
                  doi={row.doi}
                />
                {inFile ? (
                  <div className="min-w-0">
                    <p className="tracked-label mb-1 text-[10px] font-semibold text-text-muted">
                      Matches an earlier row of this file ({how})
                    </p>
                    <p className="text-sm text-text">{row.matched_title}</p>
                  </div>
                ) : (
                  <Details
                    heading={`Matches a paper in the review (${how})`}
                    title={row.matched_title}
                    authors={row.matched_authors}
                    year={row.matched_year}
                    doi={row.matched_doi}
                  />
                )}
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Modal>
  )
}
