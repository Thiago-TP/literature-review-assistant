import { ChevronDown, Lock, Pencil } from 'lucide-react'
import { usePersistentState } from '../hooks/usePersistentState'
import type { PaperDetail, TagField, TagOption } from '../types'
import { FoldAllButtons, SectionHeading } from './ui'

function OptionPill({
  option,
  isSelected,
  onClick,
}: {
  option: TagOption
  isSelected: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      // The tag's meaning from the review plan, on hover. A native title
      // rather than a popover: it costs no markup, works on a button that is
      // already here, and matches how the progress tiles carry their meaning.
      title={option.description ?? undefined}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
        isSelected
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-border bg-surface text-text-muted hover:border-accent hover:text-text'
      } ${option.description ? 'underline decoration-dotted underline-offset-2' : ''}`}
    >
      {option.value}
    </button>
  )
}

/** Recursive row for one option + its subtopics, indented one step per depth. */
function OptionTreeRow({
  option,
  depth,
  selected,
  onToggle,
}: {
  option: TagOption
  depth: number
  selected: Set<number>
  onToggle: (optionId: number) => void
}) {
  return (
    <div className="flex flex-col gap-1" style={{ marginLeft: depth * 18 }}>
      <OptionPill option={option} isSelected={selected.has(option.id)} onClick={() => onToggle(option.id)} />
      {option.children.map((child) => (
        <OptionTreeRow key={child.id} option={child} depth={depth + 1} selected={selected} onToggle={onToggle} />
      ))}
    </div>
  )
}

/** The values of the paper's tags in this field, in the order the field lists them. */
function selectedValues(options: TagOption[], selected: Set<number>): string[] {
  return options.flatMap((option) => [
    ...(selected.has(option.id) ? [option.value] : []),
    ...selectedValues(option.children, selected),
  ])
}

/**
 * The paper's tags, one field per row, each folding away under its name so a
 * review with many fields stays a short list to find one in. Folded, a field
 * still shows the tags the paper has, so the column always says how the
 * paper is tagged.
 *
 * Fields open and fold by a click on their name, and stay that way from one
 * paper to the next: which fields matter for tagging rarely changes between
 * papers, so setting it once is enough. Remembered per review in this
 * browser. What is stored is the folded fields, so a field starts open --
 * one just added included, which is about to be used.
 *
 * Opening on hover was tried first and dropped: fields opening and closing
 * under a moving pointer kept shifting the rows it was aiming for.
 */
export default function TagFieldPanel({
  fields,
  paper,
  onToggle,
}: {
  fields: TagField[]
  paper: PaperDetail
  onToggle: (fieldId: number, optionId: number, checked: boolean) => void
}) {
  const [folded, setFolded] = usePersistentState<number[]>(
    `tagFieldsFolded:${paper.project_id}`,
    []
  )
  const toggleFolded = (fieldId: number) =>
    setFolded((ids) => (ids.includes(fieldId) ? ids.filter((id) => id !== fieldId) : [...ids, fieldId]))

  return (
    <div>
      <div className="-mt-1 mb-1 flex justify-end">
        <FoldAllButtons ids={fields.map((field) => field.id)} folded={folded} onChange={setFolded} />
      </div>
      <div className="flex flex-col gap-1.5">
        {fields.map((field) => {
          const selected = new Set(paper.tags[field.id] ?? [])
          const hasNesting = field.options.some((o) => o.children.length > 0)
          const open = !folded.includes(field.id)
          const summary = selectedValues(field.options, selected)
          const listId = `tag-field-${field.id}-tags`
          // A field this paper has a tag in is tinted; one without stays on
          // the card, so what is left to tag is what has no colour. Every row
          // keeps the same rounded padding either way, so tagging a field
          // changes its colour and nothing else.
          const tagged = selected.size > 0
          return (
            <div
              key={field.id}
              className={`rounded-md px-3 py-2 ${open ? 'pb-3' : ''} ${tagged ? 'bg-field-tagged' : ''}`}
            >
              <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => toggleFolded(field.id)}
                title={open ? 'Fold this field away' : "Show this field's tags"}
                className="flex w-full items-center gap-2 text-left"
              >
                <SectionHeading as="span" className="shrink-0">
                  {field.is_protected ? (
                    <Lock size={13} className="text-text-muted" />
                  ) : (
                    <Pencil size={13} className="text-text-muted" />
                  )}
                  <span title={field.description ?? undefined}>{field.name}</span>
                </SectionHeading>
                {/* Folded, the tags the paper already has stand in for the
                    list, so the column still says how this paper is tagged. */}
                {!open && (
                  <span
                    className={`min-w-0 truncate text-xs ${summary.length > 0 ? 'text-text' : 'italic text-text-muted'}`}
                    title={summary.length > 0 ? summary.join(', ') : undefined}
                  >
                    {summary.length > 0
                      ? summary.join(', ')
                      : field.options.length > 0
                        ? 'not tagged'
                        : 'no tags defined'}
                  </span>
                )}
                <span className="ml-auto flex shrink-0 items-center text-text-muted">
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className={`transition-transform ${open ? '' : '-rotate-90'}`}
                  />
                </span>
              </button>
              {open && (
                <div id={listId} className="mt-3">
                  {field.options.length === 0 && (
                    <p className="text-xs text-text-muted">No tags defined yet.</p>
                  )}
                  {hasNesting ? (
                    <div className="flex flex-col gap-1.5">
                      {field.options.map((option) => (
                        <OptionTreeRow
                          key={option.id}
                          option={option}
                          depth={0}
                          selected={selected}
                          onToggle={(optionId) => onToggle(field.id, optionId, !selected.has(optionId))}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {field.options.map((option) => (
                        <OptionPill
                          key={option.id}
                          option={option}
                          isSelected={selected.has(option.id)}
                          onClick={() => onToggle(field.id, option.id, !selected.has(option.id))}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
