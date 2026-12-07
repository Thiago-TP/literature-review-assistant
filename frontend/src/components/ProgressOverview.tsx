import { useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronRight, Pencil, Star } from 'lucide-react'
import type { PaperListItem } from '../types'
import { FULLY_TAGGED_HINT, percentLabel, trimScale } from '../format'
import { MAX_RATING } from '../constants'
import Sortable from './Sortable'
import { SectionHeading } from './ui'

const HEADING_ID = 'review-progress-heading'
const GRID_ID = 'review-progress-grid'

/**
 * Tiles are painted with a five-step ramp plus a success green, so a corner
 * badge sits on anything from near-white to near-black depending on progress
 * and theme. A thin light halo keeps the badges legible on every one of them
 * without needing a per-background colour.
 */
const BADGE_HALO = 'drop-shadow(0 0 1.2px rgba(255, 255, 255, 0.95))'
const STAR_FILL = '#f5c518'
const STAR_STROKE = '#6b4e00'

/**
 * The notes pencil rides on a filled chip rather than a bare outline. A stroke
 * alone had to be dark to read on the pale end of the ramp and light to read
 * on the deep end, which no single colour satisfies; a light chip with a dark
 * rim carries its own contrast onto every tile colour in both themes.
 */
const NOTE_CHIP_BG = '#f7f4ea'
const NOTE_CHIP_RIM = 'rgba(0, 0, 0, 0.55)'
const NOTE_CHIP_FG = '#15161a'

/**
 * Sequential ramp encoding "how many fields are filled in" as magnitude. The
 * steps themselves are palette tokens (see index.css), so each theme gets its
 * own validated ramp and switching theme repaints the tiles through CSS --
 * reading the theme from JavaScript here would leave them on the old ramp
 * until something else happened to re-render the grid.
 *
 * Full completion gets the app's "success" token plus a check icon instead,
 * since "fully reviewed" is a distinct state, not just the top of the scale.
 */
const SEQUENTIAL_STEPS = [
  'var(--color-progress-1)',
  'var(--color-progress-2)',
  'var(--color-progress-3)',
  'var(--color-progress-4)',
  'var(--color-progress-5)',
]

function colorFor(filled: number, total: number): string {
  if (total === 0 || filled === 0) return 'var(--color-border)'
  if (filled === total) return 'var(--color-success)'
  const ratio = filled / total
  const last = SEQUENTIAL_STEPS.length - 1
  const index = Math.min(last, Math.max(0, Math.round(ratio * last)))
  return SEQUENTIAL_STEPS[index]
}

/**
 * A paper tagged Insufficient for Adherence is out of the review in all but
 * name, so its tile drops the progress ramp -- how many fields it has would
 * otherwise keep asking for tags nobody needs -- for the danger colour, struck
 * through. The stroke is the non-colour half of the signal, for anyone who
 * cannot tell the red from the ramp.
 */
const INSUFFICIENT_BG = 'var(--color-danger)'

/** The strike across an insufficiently adherent tile, bottom-left to top-right. */
function Strike({ className }: { className: string }) {
  // In a 10-unit box so the stroke keeps its proportions at tile and legend size.
  return (
    <svg viewBox="0 0 10 10" className={`pointer-events-none ${className}`} aria-hidden="true">
      <line
        x1="2"
        y1="8"
        x2="8"
        y2="2"
        stroke="var(--color-danger-fg)"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** One small square in the legend's ramp. */
function Swatch({ color, children }: { color: string; children?: ReactNode }) {
  return (
    <span
      className="relative flex h-3 w-3 shrink-0 items-center justify-center rounded-[2px]"
      style={{ backgroundColor: color }}
    >
      {children}
    </span>
  )
}

/**
 * Colour and badges are the only thing carrying meaning in the grid, so the
 * key that decodes them travels with it.
 */
function Legend() {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-text-muted">
      <span className="flex items-center gap-1.5">
        no tags
        <span className="flex items-center gap-0.5">
          <Swatch color="var(--color-border)" />
          {SEQUENTIAL_STEPS.map((step) => (
            <Swatch key={step} color={step} />
          ))}
        </span>
        most tags
      </span>
      <span className="flex items-center gap-1.5">
        <Swatch color="var(--color-success)">
          <Check size={8} strokeWidth={3.5} className="text-[var(--color-success-fg)]" />
        </Swatch>
        every field tagged
      </span>
      <span className="flex items-center gap-1.5">
        <Swatch color={INSUFFICIENT_BG}>
          <Strike className="h-3 w-3" />
        </Swatch>
        insufficient adherence
      </span>
      <span className="flex items-center gap-1.5">
        <Star size={11} fill={STAR_FILL} stroke={STAR_STROKE} strokeWidth={2} className="shrink-0" />
        rated
      </span>
      <span className="flex items-center gap-1.5">
        <span
          className="flex h-3 w-3 shrink-0 items-center justify-center rounded-[3px]"
          style={{ backgroundColor: NOTE_CHIP_BG, boxShadow: `0 0 0 0.5px ${NOTE_CHIP_RIM}` }}
        >
          <Pencil size={8} stroke={NOTE_CHIP_FG} strokeWidth={2.75} />
        </span>
        has notes
      </span>
    </div>
  )
}

export default function ProgressOverview({
  papers,
  currentPaperId,
  onSelect,
  collapsed,
  onToggleCollapsed,
  controls,
  below,
  outsideFilterId = null,
  filtered = false,
  groups,
  onRenameGroup,
  onReorderGroups,
}: {
  /** In the order to show them, which is also the order they are worked through. */
  papers: PaperListItem[]
  currentPaperId: number | null
  onSelect: (paperId: number) => void
  /**
   * Whether the grid is folded away. Kept by the page, which also decides
   * whether the filter shows while it is (see `below`).
   */
  collapsed: boolean
  onToggleCollapsed: () => void
  /**
   * Controls over which papers the grid shows and in what order, at the
   * right of the header. Outside the fold button, and still there when the
   * grid is folded, because they also decide where previous and next go.
   */
  controls?: ReactNode
  /** Shown under the header when given: the filter, when it is open. */
  below?: ReactNode
  /**
   * The open paper when a filter is on that it does not match -- tagged out
   * of it, say. It keeps its tile so the reviewer is not pulled off it
   * mid-work, marked as outside the filter and left out of the counts.
   */
  outsideFilterId?: number | null
  /** Whether a filter is narrowing `papers` down. */
  filtered?: boolean
  /**
   * The spreadsheets papers came from, when progress is split by file: the
   * grid becomes one section per group, each with its own count, in the
   * order given -- which `papers` should already follow, so the sections
   * read in the order previous and next walk them.
   */
  groups?: {
    key: string
    label: string
    /** The reviewer's name for it, if any; `defaultLabel` is its own. */
    alias?: string | null
    defaultLabel?: string
    title?: string
    ids: Set<number>
  }[]
  /** Names a group; a blank `alias` goes back to its own name. */
  onRenameGroup?: (key: string, alias: string) => void
  /** Every group's key, in the order the reviewer dragged them into. */
  onReorderGroups?: (keys: string[]) => void
}) {
  const [renaming, setRenaming] = useState<string | null>(null)
  // Escape cancels the box; this stops the blur that may follow from saving.
  const renameCancelled = useRef(false)
  // Out of the papers still in the review, as on the dashboard: one tagged
  // Insufficient has no more tags to collect, so it is in neither number.
  const tallyOf = (list: PaperListItem[]) => {
    const inReview = list.filter((p) => p.id !== outsideFilterId && !p.insufficient_adherence)
    const fullyTagged = inReview.filter(
      (p) => p.total_field_count > 0 && p.filled_field_count === p.total_field_count
    ).length
    return {
      fullyTagged,
      inReview: inReview.length,
      percent: percentLabel(fullyTagged, inReview.length),
    }
  }
  const shown = papers.filter((paper) => paper.id !== outsideFilterId)
  const { fullyTagged, inReview, percent } = tallyOf(papers)

  // Each group's papers in the order given. A group the filter has emptied
  // is left out; a paper in no group (one added a moment ago, before the
  // groups caught up) goes in a section of its own rather than vanish.
  type Section = {
    id: string
    key: string
    label: string
    alias?: string | null
    defaultLabel?: string
    title?: string
    papers: PaperListItem[]
  }
  let sections: Section[] | undefined
  let rest: Section | undefined
  if (groups) {
    sections = groups
      .map((group) => ({
        ...group,
        id: group.key,
        papers: papers.filter((p) => group.ids.has(p.id)),
      }))
      .filter((section) => section.papers.length > 0)
    const grouped = new Set(groups.flatMap((group) => [...group.ids]))
    const ungrouped = papers.filter((p) => !grouped.has(p.id))
    if (ungrouped.length > 0) rest = { id: 'rest', key: 'rest', label: 'Just added', papers: ungrouped }
  }

  // The sections shown can be fewer than the review's groups -- the filter
  // hides the ones it empties -- but a new order has to name them all. The
  // shown ones take their new order in the places they held; the hidden ones
  // keep theirs.
  function reorderShown(shownKeys: string[]) {
    if (!groups || !onReorderGroups) return
    const moved = new Set(shownKeys)
    let next = 0
    onReorderGroups(groups.map((group) => (moved.has(group.key) ? shownKeys[next++] : group.key)))
  }

  function finishRename(section: Section, value: string) {
    setRenaming(null)
    if (renameCancelled.current) {
      renameCancelled.current = false
      return
    }
    if (value.trim() !== (section.alias ?? '')) onRenameGroup?.(section.key, value)
  }

  function renderSection(section: Section, grip: ReactNode, dragging: boolean) {
    const tally = tallyOf(section.papers)
    const canRename = onRenameGroup && section !== rest
    return (
      // Held, a section is ringed in the accent colour, as a dragged field is.
      <div
        className={
          dragging ? 'rounded-md ring-2 ring-accent ring-offset-4 ring-offset-[var(--color-surface)]' : undefined
        }
      >
        <div className="mb-1.5 flex items-center justify-between gap-3 text-xs">
          <span className="flex min-w-0 items-center gap-1.5">
            {grip}
            {renaming === section.key ? (
              <input
                autoFocus
                aria-label={`Name for ${section.defaultLabel ?? section.label}`}
                defaultValue={section.alias ?? ''}
                placeholder={section.defaultLabel}
                onFocus={(e) => e.currentTarget.select()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') {
                    renameCancelled.current = true
                    e.currentTarget.blur()
                  }
                }}
                onBlur={(e) => finishRename(section, e.currentTarget.value)}
                className="w-72 max-w-full rounded border border-accent bg-surface px-1.5 py-0.5 text-xs font-medium text-text outline-none"
              />
            ) : (
              <>
                <span className="min-w-0 truncate font-medium text-text" title={section.title}>
                  {section.label}
                </span>
                {canRename && (
                  <button
                    type="button"
                    aria-label={`Name ${section.label}`}
                    title="Give this group a name of your own. Its file name stays, on hover."
                    onClick={() => setRenaming(section.key)}
                    className="shrink-0 text-text-muted hover:text-accent"
                  >
                    <Pencil size={11} />
                  </button>
                )}
              </>
            )}
          </span>
          <span className="shrink-0 text-text-muted" title={FULLY_TAGGED_HINT}>
            {tally.fullyTagged} of {tally.inReview} fully tagged
            {tally.percent !== null && (
              <span className="ml-1.5 font-medium text-text">{tally.percent}</span>
            )}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5" role="list" aria-label={section.label}>
          {section.papers.map(renderTile)}
        </div>
      </div>
    )
  }

  /** One paper's tile: its progress as colour, its rating and notes as corner badges. */
  function renderTile(paper: PaperListItem) {
    const complete = paper.total_field_count > 0 && paper.filled_field_count === paper.total_field_count
    const isCurrent = paper.id === currentPaperId
    const rated = paper.rating !== null
    const hasNotes = paper.notes.trim().length > 0
    const insufficient = paper.insufficient_adherence
    const outside = paper.id === outsideFilterId
    const summary = [
      paper.title,
      outside ? 'open, but outside the filter' : null,
      // Placing a tile in time, for when the grid runs by year.
      paper.year !== null ? String(paper.year) : 'no year',
      insufficient ? 'insufficient adherence' : null,
      `${paper.filled_field_count}/${paper.total_field_count} fields filled`,
      rated ? `rated ${paper.rating}/${trimScale(MAX_RATING)}` : null,
      hasNotes ? 'has notes' : null,
      // The tile has no tags to name, so this is the plain total; the
      // score beside the paper itself explains where it came from.
      `score ${paper.score} (tag weights + rating)`,
    ]
      .filter(Boolean)
      .join('\n')
    return (
      <button
        key={paper.id}
        role="listitem"
        title={summary}
        onClick={() => onSelect(paper.id)}
        style={{
          backgroundColor: insufficient
            ? INSUFFICIENT_BG
            : colorFor(paper.filled_field_count, paper.total_field_count),
        }}
        // The open paper is ringed; one outside the filter gets a dashed
        // outline instead, which says "here for now" rather than "part of
        // the set".
        className={`relative h-7 w-7 rounded transition-transform hover:scale-110 ${
          outside
            ? 'outline-2 outline-offset-2 outline-dashed outline-accent'
            : isCurrent
              ? 'ring-2 ring-offset-2 ring-accent ring-offset-[var(--color-surface)]'
              : ''
        }`}
      >
        {/* First, so the corner badges sit on top of it. */}
        {insufficient && <Strike className="absolute inset-0 h-full w-full" />}
        {rated && (
          <Star
            size={10}
            fill={STAR_FILL}
            stroke={STAR_STROKE}
            strokeWidth={2}
            style={{ filter: BADGE_HALO }}
            className="absolute left-[1px] top-[1px]"
            aria-hidden="true"
          />
        )}
        {hasNotes && (
          <span
            className="absolute bottom-[1px] right-[1px] flex h-3 w-3 items-center justify-center rounded-[3px]"
            style={{ backgroundColor: NOTE_CHIP_BG, boxShadow: `0 0 0 0.5px ${NOTE_CHIP_RIM}` }}
            aria-hidden="true"
          >
            <Pencil size={8} stroke={NOTE_CHIP_FG} strokeWidth={2.75} />
          </span>
        )}
        {/* Top-right rather than centred: the notes chip now occupies the
            bottom-right, and a centred check overlapped it. Completion is
            still carried mainly by the tile turning the success colour --
            the check is the redundant, non-colour encoding of it. */}
        {complete && (
          <Check
            size={11}
            strokeWidth={3.25}
            className="absolute right-[1px] top-[1px] text-[var(--color-success-fg)]"
            aria-hidden="true"
          />
        )}
      </button>
    )
  }

  return (
    <section aria-labelledby={HEADING_ID}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 id={HEADING_ID} className="min-w-0 flex-1">
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls={GRID_ID}
            className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 text-left"
          >
            <span className="flex items-center gap-1.5 text-text">
              {collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
              <SectionHeading as="span">Review progress</SectionHeading>
            </span>
            <span className="text-xs font-normal text-text-muted" title={FULLY_TAGGED_HINT}>
              {fullyTagged} of {inReview} fully tagged
              {percent !== null && <span className="ml-1.5 font-medium text-text">{percent}</span>}
            </span>
          </button>
        </h2>
        {controls}
      </div>
      {below}

      <div id={GRID_ID} className={collapsed ? 'hidden' : 'mt-3'}>
      {filtered && shown.length === 0 && (
        <p className="mb-2 text-xs text-text-muted">No papers match the filter.</p>
      )}
      {sections ? (
        <div className="flex flex-col gap-4">
          {onReorderGroups ? (
            <Sortable
              items={sections}
              label={(section) => section.label}
              gripSize={13}
              onReorder={reorderShown}
              className="flex flex-col gap-4"
            >
              {(section, grip, dragging) => renderSection(section, grip, dragging)}
            </Sortable>
          ) : (
            sections.map((section) => (
              <div key={section.key}>{renderSection(section, null, false)}</div>
            ))
          )}
          {rest && renderSection(rest, null, false)}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5" role="list">
          {papers.map(renderTile)}
        </div>
      )}
        <Legend />
      </div>
    </section>
  )
}
