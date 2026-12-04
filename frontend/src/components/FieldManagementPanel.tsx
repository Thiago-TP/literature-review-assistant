import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, ListTree, Pencil, Plus, Trash2 } from 'lucide-react'
import type { TagField, TagOption } from '../types'
import { useFieldMutations } from '../hooks/useTagFields'
import { usePersistentState } from '../hooks/usePersistentState'
import Sortable from './Sortable'
import { Button, Card, Input, SectionHeading, Select } from './ui'
import { MAX_TAG_WEIGHT } from '../constants'

/**
 * Where a tag could be moved to: every other tag of its field, named by its
 * path. The tag itself and its own subtopics are left out, since a tag
 * cannot go under itself.
 */
function moveDestinations(
  options: TagOption[],
  movingId: number,
  path: string[] = []
): { id: number; label: string }[] {
  return options.flatMap((option) => {
    if (option.id === movingId) return []
    const here = [...path, option.value]
    return [{ id: option.id, label: here.join(' › ') }, ...moveDestinations(option.children, movingId, here)]
  })
}

/** The id of the tag `id` sits under, or null for a topic. */
function parentOf(options: TagOption[], id: number, parent: number | null = null): number | null | undefined {
  for (const option of options) {
    if (option.id === id) return parent
    const found = parentOf(option.children, id, option.id)
    if (found !== undefined) return found
  }
  return undefined
}

function extractErrorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message)
  }
  return 'Something went wrong'
}

export default function FieldManagementPanel({ projectId, fields }: { projectId: number; fields: TagField[] }) {
  // Persisted, not plain state: leaving for the dashboard unmounts this
  // page, and coming back to a panel you had deliberately opened -- and a
  // field you had expanded -- closed again means redoing the clicks every
  // time. Tag ids are unique across projects, so a field expanded in another
  // review simply matches nothing here.
  const [open, setOpen] = usePersistentState('fieldPanelOpen', false)
  const [expandedFieldId, setExpandedFieldId] = usePersistentState<number | null>(
    'fieldPanelExpandedField',
    null
  )
  const [newFieldName, setNewFieldName] = useState('')
  const [renamingFieldId, setRenamingFieldId] = useState<number | null>(null)
  const [renameValue, setRenameValue] = useState('')

  const [renamingOptionId, setRenamingOptionId] = useState<number | null>(null)
  const [optionRenameValue, setOptionRenameValue] = useState('')
  const [addingChildToOptionId, setAddingChildToOptionId] = useState<number | null>(null)
  const [newChildValue, setNewChildValue] = useState('')
  const [newRootOptionValue, setNewRootOptionValue] = useState('')
  const [movingOptionId, setMovingOptionId] = useState<number | null>(null)
  // The destination picked, as the select holds it: '' for the top level.
  const [moveTarget, setMoveTarget] = useState('')

  const mutations = useFieldMutations(projectId)

  const customFields = fields.filter((f) => !f.is_protected)

  function saveWeight(fieldId: number, optionId: number, raw: string) {
    const weight = Number(raw)
    if (Number.isNaN(weight)) return
    mutations.updateOption.mutate(
      { fieldId, optionId, weight },
      { onError: (error) => alert(extractErrorMessage(error)) }
    )
  }

  /**
   * One level of a field's tags -- its topics, or one tag's subtopics -- in an
   * order of the reviewer's choosing. Dragging only moves a tag among its own
   * level; changing level is what the move button beside it is for.
   */
  function renderOptionLevel(
    options: TagOption[],
    fieldId: number,
    parentOptionId: number | null,
    isProtected: boolean,
    depth: number,
    className: string
  ) {
    return (
      <Sortable
        items={options}
        label={(option) => option.value}
        gripSize={12}
        onReorder={(optionIds) =>
          mutations.reorderOptions.mutate(
            { fieldId, parentOptionId, optionIds },
            { onError: (error) => alert(extractErrorMessage(error)) }
          )
        }
        className={className}
      >
        {(option, grip, dragging) => renderOptionNode(option, fieldId, isProtected, depth, grip, dragging)}
      </Sortable>
    )
  }

  function renderOptionNode(
    option: TagOption,
    fieldId: number,
    isProtected: boolean,
    depth: number,
    grip: ReactNode,
    dragging: boolean
  ) {
    const fieldOptions = fields.find((field) => field.id === fieldId)?.options ?? []
    const currentParent = parentOf(fieldOptions, option.id) ?? null
    return (
      <div style={{ marginLeft: depth * 18 }}>
        <div
          className={`flex items-center gap-1 rounded-full bg-surface-muted py-1 pl-1.5 pr-1 text-xs text-text ${
            dragging ? 'ring-2 ring-accent' : ''
          }`}
        >
          {grip}
          <span>{option.value}</span>
          <input
            type="number"
            step="0.5"
            min={0}
            max={MAX_TAG_WEIGHT}
            defaultValue={option.weight}
            onBlur={(e) => saveWeight(fieldId, option.id, e.target.value)}
            title={`This tag's contribution to the paper score (0 to ${MAX_TAG_WEIGHT}, in steps of 0.5)`}
            aria-label={`Score contribution of ${option.value}`}
            className="ml-1 w-12 rounded border border-border bg-surface px-1 py-0.5 text-right text-xs text-text"
          />
          {!isProtected && (
            <>
              <button
                aria-label={`Add subtopic under ${option.value}`}
                onClick={() => {
                  setAddingChildToOptionId(option.id)
                  setNewChildValue('')
                }}
                className="ml-1 text-text-muted hover:text-accent"
              >
                <Plus size={12} />
              </button>
              <button
                aria-label={`Move ${option.value} to another level`}
                aria-expanded={movingOptionId === option.id}
                title="Make it a subtopic of another tag, or a topic of its own"
                onClick={() => {
                  if (movingOptionId === option.id) {
                    setMovingOptionId(null)
                    return
                  }
                  setMovingOptionId(option.id)
                  setMoveTarget(currentParent === null ? '' : String(currentParent))
                }}
                className={movingOptionId === option.id ? 'text-accent' : 'text-text-muted hover:text-accent'}
              >
                <ListTree size={12} />
              </button>
              <button
                aria-label={`Rename ${option.value}`}
                onClick={() => {
                  setRenamingOptionId(option.id)
                  setOptionRenameValue(option.value)
                }}
                className="text-text-muted hover:text-accent"
              >
                <Pencil size={11} />
              </button>
              <button
                aria-label={`Delete ${option.value}`}
                onClick={() => {
                  mutations.deleteOption.mutate(
                    { fieldId, optionId: option.id },
                    { onError: (error) => alert(extractErrorMessage(error)) }
                  )
                }}
                className="text-text-muted hover:text-danger"
              >
                ×
              </button>
            </>
          )}
        </div>

        {renamingOptionId === option.id && (
          <form
            className="mt-1 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const value = optionRenameValue.trim()
              if (!value) return
              mutations.updateOption.mutate(
                { fieldId, optionId: option.id, value },
                {
                  onSuccess: () => setRenamingOptionId(null),
                  onError: (error) => alert(extractErrorMessage(error)),
                }
              )
            }}
          >
            <Input
              className="min-w-0"
              value={optionRenameValue}
              onChange={(e) => setOptionRenameValue(e.target.value)}
              autoFocus
            />
            <Button type="submit" variant="secondary" className="shrink-0">
              Save
            </Button>
          </form>
        )}

        {movingOptionId === option.id && (
          <form
            className="mt-1 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              mutations.moveOption.mutate(
                {
                  fieldId,
                  optionId: option.id,
                  parentOptionId: moveTarget === '' ? null : Number(moveTarget),
                },
                {
                  onSuccess: () => setMovingOptionId(null),
                  onError: (error) => alert(extractErrorMessage(error)),
                }
              )
            }}
          >
            <Select
              compact={false}
              className="min-w-0"
              aria-label={`Where ${option.value} goes`}
              value={moveTarget}
              onChange={(e) => setMoveTarget(e.target.value)}
              autoFocus
            >
              <option value="">Top level, as a topic</option>
              {moveDestinations(fieldOptions, option.id).map((destination) => (
                <option key={destination.id} value={destination.id}>
                  Under {destination.label}
                </option>
              ))}
            </Select>
            <Button
              type="submit"
              variant="secondary"
              className="shrink-0"
              disabled={moveTarget === (currentParent === null ? '' : String(currentParent))}
            >
              Move
            </Button>
          </form>
        )}

        {addingChildToOptionId === option.id && (
          <form
            className="mt-1 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const value = newChildValue.trim()
              if (!value) return
              mutations.addOption.mutate(
                { fieldId, value, parentOptionId: option.id },
                {
                  onSuccess: () => setAddingChildToOptionId(null),
                  onError: (error) => alert(extractErrorMessage(error)),
                }
              )
            }}
          >
            <Input
              className="min-w-0"
              placeholder="New subtopic"
              value={newChildValue}
              onChange={(e) => setNewChildValue(e.target.value)}
              autoFocus
            />
            <Button type="submit" variant="secondary" className="shrink-0">
              Add
            </Button>
          </form>
        )}

        {option.children.length > 0 &&
          renderOptionLevel(
            option.children,
            fieldId,
            option.id,
            isProtected,
            depth + 1,
            'mt-1.5 flex flex-col gap-1.5'
          )}
      </div>
    )
  }

  return (
    <Card className="p-5">
      <button
        className="flex w-full items-center justify-between text-left"
        onClick={() => setOpen((o) => !o)}
      >
        <SectionHeading as="p">Manage fields and tags</SectionHeading>
        {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
      </button>

      {open && (
        <div className="mt-3 flex flex-col gap-4">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const name = newFieldName.trim()
              if (!name) return
              mutations.addField.mutate(name, { onSuccess: () => setNewFieldName('') })
            }}
          >
            <Input
              className="min-w-0"
              placeholder="New field (e.g. Domain)"
              value={newFieldName}
              onChange={(e) => setNewFieldName(e.target.value)}
            />
            <Button type="submit" variant="secondary" className="shrink-0">
              <Plus size={15} /> Add field
            </Button>
          </form>
          {mutations.addField.isError && (
            <p className="text-xs text-danger">{extractErrorMessage(mutations.addField.error)}</p>
          )}

          {/* The order here is the order everywhere: the tag panel, the review
              plan and the export all follow it. */}
          <Sortable
            items={fields}
            label={(field) => field.name}
            onReorder={(fieldIds) =>
              mutations.reorderFields.mutate(fieldIds, {
                onError: (error) => alert(extractErrorMessage(error)),
              })
            }
            className="flex flex-col gap-4"
          >
            {(field, grip, dragging) => (
              <div
                className={`rounded-md border p-3 ${
                  dragging ? 'border-accent ring-1 ring-accent' : 'border-border'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {grip}
                    <button
                      className="flex items-center gap-1.5 text-sm font-medium text-text"
                      onClick={() => setExpandedFieldId((id) => (id === field.id ? null : field.id))}
                    >
                      {expandedFieldId === field.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      {field.name}
                      {field.is_protected && <span className="text-xs font-normal text-text-muted">(protected)</span>}
                    </button>
                  </div>
                  {!field.is_protected && (
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        aria-label="Rename field"
                        onClick={() => {
                          setRenamingFieldId(field.id)
                          setRenameValue(field.name)
                        }}
                      >
                        <Pencil size={14} />
                      </Button>
                      <Button
                        variant="ghost"
                        aria-label="Delete field"
                        onClick={() => {
                          if (confirm(`Delete the field "${field.name}" and all of its tags?`)) {
                            mutations.deleteField.mutate(field.id)
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  )}
                </div>

                {renamingFieldId === field.id && (
                  <form
                    className="mt-2 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      const name = renameValue.trim()
                      if (!name) return
                      mutations.renameField.mutate(
                        { fieldId: field.id, name },
                        { onSuccess: () => setRenamingFieldId(null) }
                      )
                    }}
                  >
                    <Input
                      className="min-w-0"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      autoFocus
                    />
                    <Button type="submit" variant="secondary" className="shrink-0">
                      Save
                    </Button>
                  </form>
                )}

                {expandedFieldId === field.id && (
                  <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
                    {/* Built-in fields have no +, rename or delete controls, so
                        only the weight half of this applies to them -- and that
                        half does, since their tags can still be re-weighted. */}
                    <p className="text-xs text-text-muted">
                      {!field.is_protected && (
                        <>
                          Use the + on each tag to add a subtopic (and inside it, a sub-subtopic, and so
                          on), and the tree beside it to make a tag a subtopic of another, or a topic of
                          its own.{' '}
                        </>
                      )}
                      The number next to each tag is how much it contributes to the paper score (0 to{' '}
                      {MAX_TAG_WEIGHT}, in steps of 0.5). Drag a tag by its grip to move it among its
                      neighbours.
                    </p>
                    {renderOptionLevel(
                      field.options,
                      field.id,
                      null,
                      field.is_protected,
                      0,
                      'flex flex-col gap-1.5'
                    )}
                    {!field.is_protected && (
                      <form
                        className="mt-1 flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault()
                          const value = newRootOptionValue.trim()
                          if (!value) return
                          mutations.addOption.mutate(
                            { fieldId: field.id, value },
                            { onSuccess: () => setNewRootOptionValue('') }
                          )
                        }}
                      >
                        <Input
                          className="min-w-0"
                          placeholder="New topic"
                          value={newRootOptionValue}
                          onChange={(e) => setNewRootOptionValue(e.target.value)}
                        />
                        <Button type="submit" variant="secondary" className="shrink-0">
                          <Plus size={14} />
                        </Button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )}
          </Sortable>

          {customFields.length === 0 && (
            <p className="text-xs text-text-muted">
              The "Adherence" and "Contribution Type" fields are built in. Add your own fields above.
            </p>
          )}
        </div>
      )}
    </Card>
  )
}
