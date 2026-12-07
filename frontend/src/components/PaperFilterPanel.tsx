import { X } from 'lucide-react'
import type { TagField } from '../types'
import { DOI_FILTERS, tagChoices, type PaperFilter, type TagChoice } from '../paperFilter'
import { Input, Select } from './ui'

/** A year box's text as a year, or null for empty or not a whole number. */
function toYear(raw: string): number | null {
  const year = Number(raw)
  return raw.trim() === '' || !Number.isInteger(year) ? null : year
}

/** The earliest and latest years among the review's papers. */
export type YearBounds = { min: number; max: number }

/**
 * The workspace's filter, opened under the progress heading: text boxes for
 * title, author and journal, a year range, and tags picked from a list and
 * shown as chips. Changes apply as they are made; there is nothing to submit,
 * and clearing it is the heading's job, where it shows whether the panel is
 * open or not.
 *
 * Drawn in the tint of a tagged field, so it reads as a panel that opened
 * rather than as part of the progress grid below it.
 */
export default function PaperFilterPanel({
  filter,
  onChange,
  fields,
  chosenTags,
  years,
  abstractStatus = 'idle',
}: {
  filter: PaperFilter
  onChange: (filter: PaperFilter) => void
  fields: TagField[]
  /** The filter's tags that still exist, as the compiled filter names them. */
  chosenTags: TagChoice[]
  /** What the year boxes are held to; null when no paper has a year. */
  years: YearBounds | null
  /** How the abstract search behind the box is doing, shown beside its label. */
  abstractStatus?: 'idle' | 'searching' | 'failed'
}) {
  const set = (change: Partial<PaperFilter>) => onChange({ ...filter, ...change })
  const chosen = new Set(chosenTags.map((tag) => tag.id))
  const choices = tagChoices(fields).filter((choice) => !chosen.has(choice.id))
  // A year outside the review's is brought inside on leaving the box rather
  // than as it is typed: "2015" starts as "2", and holding that to the
  // earliest year would leave the box impossible to type in.
  const withinYears = (year: number | null) =>
    year === null || years === null ? year : Math.min(years.max, Math.max(years.min, year))

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-md bg-field-tagged p-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          Title contains
          <Input compact value={filter.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          {/* One line, so a status never pushes this box below its neighbours. */}
          <span className="flex items-baseline justify-between gap-2 whitespace-nowrap">
            <span className="truncate">Abstract contains</span>
            {abstractStatus === 'searching' && <span className="shrink-0 italic">searching…</span>}
            {abstractStatus === 'failed' && (
              <span
                className="shrink-0 text-danger"
                title="The search did not go through, so the abstract is not being used to filter. It is tried again as you type."
              >
                search failed
              </span>
            )}
          </span>
          <Input
            compact
            value={filter.abstract}
            onChange={(e) => set({ abstract: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          Author contains
          <Input compact value={filter.author} onChange={(e) => set({ author: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          Journal contains
          <Input compact value={filter.journal} onChange={(e) => set({ journal: e.target.value })} />
        </label>
        <div className="flex flex-col gap-1 text-xs text-text-muted">
          Year
          <div className="flex items-center gap-1.5">
            <Input
              compact
              type="number"
              min={years?.min}
              max={years?.max}
              placeholder={years ? `from ${years.min}` : 'from'}
              aria-label="Year from"
              value={filter.yearFrom ?? ''}
              onChange={(e) => set({ yearFrom: toYear(e.target.value) })}
              onBlur={() => set({ yearFrom: withinYears(filter.yearFrom) })}
            />
            <span aria-hidden="true">–</span>
            <Input
              compact
              type="number"
              min={years?.min}
              max={years?.max}
              placeholder={years ? `to ${years.max}` : 'to'}
              aria-label="Year to"
              value={filter.yearTo ?? ''}
              onChange={(e) => set({ yearTo: toYear(e.target.value) })}
              onBlur={() => set({ yearTo: withinYears(filter.yearTo) })}
            />
          </div>
        </div>
        <label className="flex flex-col gap-1 text-xs text-text-muted">
          DOI
          <Select
            className="w-full"
            aria-label="DOI"
            value={filter.doi}
            onChange={(e) => {
              const choice = DOI_FILTERS.find((option) => option.value === e.target.value)
              if (choice) set({ doi: choice.value })
            }}
          >
            {DOI_FILTERS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Select
          aria-label="Add a tag to filter by"
          value=""
          onChange={(e) => {
            const id = Number(e.target.value)
            if (id) set({ tagIds: [...filter.tagIds, id] })
          }}
        >
          <option value="">Add a tag…</option>
          {fields.map((field) => {
            const inField = choices.filter((choice) => choice.fieldId === field.id)
            return inField.length === 0 ? null : (
              <optgroup key={field.id} label={field.name}>
                {inField.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.label}
                  </option>
                ))}
              </optgroup>
            )
          })}
        </Select>
        {chosenTags.map((tag) => (
          <span
            key={tag.id}
            className="inline-flex items-center gap-1 rounded-full bg-accent py-0.5 pl-2.5 pr-1 text-xs text-accent-fg"
          >
            <span className="opacity-80">{tag.fieldName}:</span> {tag.label}
            <button
              type="button"
              aria-label={`Stop filtering by ${tag.label}`}
              onClick={() => set({ tagIds: filter.tagIds.filter((id) => id !== tag.id) })}
              className="rounded-full p-0.5 hover:bg-[var(--color-accent-hover)]"
            >
              <X size={12} />
            </button>
          </span>
        ))}
      </div>

      <p className="text-[11px] text-text-muted">
        A paper has to match everything filled in. Tags from the same field: any of them; from
        different fields: all. A tag includes its subtopics.
      </p>
    </div>
  )
}
