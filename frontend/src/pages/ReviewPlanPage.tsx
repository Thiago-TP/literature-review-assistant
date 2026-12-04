import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ChevronDown, ChevronsDownUp, ChevronsUpDown, Lock } from 'lucide-react'
import ThemeToggle from '../components/ThemeToggle'
import HelpLink from '../components/HelpLink'
import PlanTextBox from '../components/PlanTextBox'
import { Badge, Button, Card, SectionHeading, Spinner } from '../components/ui'
import { usePersistentState } from '../hooks/usePersistentState'
import { useReviewPlan, useUpdateReviewPlan } from '../hooks/useReviewPlan'
import { useFieldMutations } from '../hooks/useTagFields'
import { percentLabel } from '../format'
import { ADHERENCE_FIELD, PLAN_PROMPTS, PLAN_SECTIONS } from '../reviewPlanCopy'
import type { TagField, TagOption } from '../types'

/**
 * The written sections shown before the generated ones. "Anything else" comes
 * last, after the fields and tags, because it is the catch-all.
 */
const LEADING_SECTIONS = PLAN_SECTIONS.filter((key) => key !== 'other')

/**
 * How a folded section or field block hides its body: invisible and
 * zero-height rather than unmounted. An unmounted box would come back showing
 * whatever the plan query held -- which, for a box saved on the very click
 * that folded it, can still be the text from before the save. Staying mounted
 * also keeps each box laid out at its full width, so it is already the right
 * height when it unfolds. `invisible` takes the boxes out of the tab order.
 */
const FOLDED = 'invisible h-0 overflow-hidden'

/** The chevron on anything that folds: pointing down when open, right when folded. */
function FoldChevron({ collapsed, size }: { collapsed: boolean; size: number }) {
  return (
    <ChevronDown
      size={size}
      aria-hidden="true"
      className={`shrink-0 text-text-muted transition-transform ${collapsed ? '-rotate-90' : ''}`}
    />
  )
}

/**
 * Where folds are remembered: one list per review of what is folded, section
 * ids and field blocks alike, kept in the browser since it is how the page is
 * laid out on this machine rather than part of the review.
 */
const foldStorageKey = (projectId: number) => `planCollapsed:${projectId}`
const fieldFoldId = (fieldId: number) => `field-${fieldId}`

/**
 * A plan section whose heading folds it away, since answers stretch to their
 * full length and scrolling past every one of them to reach the next gets old.
 */
function Section({
  id,
  title,
  collapsed,
  onToggle,
  children,
}: {
  id: string
  title: string
  collapsed: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const bodyId = `${id}-body`
  return (
    <section id={id} className="scroll-mt-8">
      <h2 className="font-serif text-xl text-text">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          className="flex w-full items-center gap-2 text-left"
        >
          <FoldChevron collapsed={collapsed} size={18} />
          {title}
        </button>
      </h2>
      <div
        id={bodyId}
        className={`flex flex-col gap-3 text-sm leading-relaxed text-text ${
          collapsed ? FOLDED : 'mt-3'
        }`}
      >
        {children}
      </div>
    </section>
  )
}

/** The weight a tag carries, shown so the reasoning and the number sit together. */
function WeightNote({ weight }: { weight: number }) {
  return <span className="text-xs text-text-muted">weight {weight}</span>
}

/** A tag and its subtopics, indented one step per level, as the tag panel does. */
function TagBoxes({
  option,
  depth,
  onSave,
}: {
  option: TagOption
  depth: number
  onSave: (optionId: number, description: string) => void
}) {
  return (
    <div className="flex flex-col gap-2" style={{ marginLeft: depth * 18 }}>
      <div className="flex items-baseline gap-2">
        <span className="text-sm font-medium text-text">{option.value}</span>
        <WeightNote weight={option.weight} />
      </div>
      <PlanTextBox
        id={`option-${option.id}`}
        value={option.description}
        rows={2}
        placeholder={`What makes a paper "${option.value}"?`}
        onSave={(description) => onSave(option.id, description)}
      />
      {option.children.map((child) => (
        <TagBoxes key={child.id} option={child} depth={depth + 1} onSave={onSave} />
      ))}
    </div>
  )
}

/**
 * A field's note and its tags' notes. Given `fold`, its header folds it to
 * just the field's name: a field with many tags is a long run of boxes, and a
 * review can have many fields. Adherence goes without, since its section is
 * already one field and folds on its own.
 */
function FieldBlock({
  field,
  onSaveField,
  onSaveOption,
  fold,
}: {
  field: TagField
  onSaveField: (fieldId: number, description: string) => void
  onSaveOption: (optionId: number, description: string) => void
  fold?: { collapsed: boolean; onToggle: () => void }
}) {
  const collapsed = fold?.collapsed ?? false
  const bodyId = `field-${field.id}-body`
  const name = (
    <>
      {field.is_protected && <Lock size={13} className="text-text-muted" />}
      {field.name}
    </>
  )
  return (
    <Card className="p-5">
      {fold ? (
        <h3>
          <button
            type="button"
            onClick={fold.onToggle}
            aria-expanded={!collapsed}
            aria-controls={bodyId}
            className="flex w-full items-center gap-1.5 text-left text-text"
          >
            <FoldChevron collapsed={collapsed} size={16} />
            <SectionHeading as="span">{name}</SectionHeading>
          </button>
        </h3>
      ) : (
        <SectionHeading>{name}</SectionHeading>
      )}
      <div id={bodyId} className={collapsed ? FOLDED : 'mt-3'}>
        <PlanTextBox
          id={`field-${field.id}`}
          value={field.description}
          rows={2}
          placeholder="What does this field ask of a paper?"
          onSave={(description) => onSaveField(field.id, description)}
        />
        {field.options.length > 0 && (
          <div className="mt-4 flex flex-col gap-4 border-t border-border pt-4">
            {field.options.map((option) => (
              <TagBoxes key={option.id} option={option} depth={0} onSave={onSaveOption} />
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}

export default function ReviewPlanPage() {
  const { projectId: projectIdParam } = useParams()
  const projectId = Number(projectIdParam)
  const { data: plan, isLoading } = useReviewPlan(projectId)
  const updatePlan = useUpdateReviewPlan(projectId)
  const { describeField, updateOption } = useFieldMutations(projectId)
  const [collapsed, setCollapsed] = usePersistentState<string[]>(foldStorageKey(projectId), [])

  if (isLoading || !plan) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner className="h-6 w-6 text-text-muted" />
      </div>
    )
  }

  const adherence = plan.fields.find((f) => f.name === ADHERENCE_FIELD)
  const otherFields = plan.fields.filter((f) => f.name !== ADHERENCE_FIELD)
  const percent = percentLabel(plan.filled, plan.total)
  const complete = plan.filled >= plan.total

  const saveOption = (optionId: number, description: string) => {
    const field = plan.fields.find((f) => containsOption(f, optionId))
    if (field) updateOption.mutate({ fieldId: field.id, optionId, description })
  }

  const contents: [string, string][] = [
    ...LEADING_SECTIONS.map((key) => [key, PLAN_PROMPTS[key].title] as [string, string]),
    ...(adherence ? ([['adherence', 'What counts as adherent']] as [string, string][]) : []),
    ...(otherFields.length > 0
      ? ([['fields', 'What the fields and tags mean']] as [string, string][])
      : []),
    ['other', PLAN_PROMPTS.other.title],
  ]

  // Everything on the page that folds. The stored list can also name
  // sections or fields that are not on it any more; it is only ever read
  // through this one, so those leftovers change nothing.
  const foldIds = [
    ...contents.map(([id]) => id),
    ...otherFields.map((field) => fieldFoldId(field.id)),
  ]
  const isCollapsed = (id: string) => collapsed.includes(id)
  const toggle = (id: string) =>
    setCollapsed((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
  const expand = (id: string) => setCollapsed((ids) => ids.filter((x) => x !== id))
  const sectionProps = (id: string) => ({
    id,
    collapsed: isCollapsed(id),
    onToggle: () => toggle(id),
  })

  return (
    <div>
      <nav className="flex items-center justify-between border-b border-border px-8 py-4">
        <div className="flex items-center gap-3">
          <Link
            to={`/projects/${projectId}`}
            className="text-text-muted hover:text-text"
            aria-label="Back to the review"
          >
            <ArrowLeft size={18} />
          </Link>
          <span className="font-serif text-lg text-text">{plan.project_name}</span>
        </div>
        <div className="flex items-center gap-2">
          <HelpLink />
          <ThemeToggle />
        </div>
      </nav>

      <div className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="font-serif text-3xl leading-tight text-text">Review plan</h1>
        <p className="mt-3 text-text-muted">
          What you are trying to find out, and how you decide. Writing it down once keeps the
          judgements you make on paper 200 the same as the ones you made on paper 1.
        </p>

        <Card className="mt-8 p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="text-sm text-text">
              {plan.filled} of {plan.total} written
              {percent !== null && <span className="ml-1.5 font-medium">{percent}</span>}
            </span>
            <span className="flex items-center gap-1">
              <Button
                variant="ghost"
                className="!px-2 !py-1 text-xs"
                disabled={!foldIds.some(isCollapsed)}
                onClick={() => setCollapsed([])}
              >
                <ChevronsUpDown size={14} /> Expand all
              </Button>
              <Button
                variant="ghost"
                className="!px-2 !py-1 text-xs"
                disabled={foldIds.every(isCollapsed)}
                // Field blocks too, so opening the fields section afterwards
                // shows a list of field names to pick from.
                onClick={() => setCollapsed(foldIds)}
              >
                <ChevronsDownUp size={14} /> Collapse all
              </Button>
              {complete ? (
                <Badge tone="accent">Complete</Badge>
              ) : (
                <Badge tone="warning">Incomplete</Badge>
              )}
            </span>
          </div>
          <nav aria-label="Contents">
            <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
              {contents.map(([id, label]) => (
                <li key={id}>
                  {/* Jumping to a folded section opens it: the heading alone
                      is not what the link was clicked for. */}
                  <a
                    href={`#${id}`}
                    onClick={() => expand(id)}
                    className="text-accent hover:underline"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <p className="mt-3 text-xs text-text-muted">
            Nothing here is required, and everything saves as you leave a box. The count covers the
            five written sections, a note on each field, and what each level of Adherence means.
            Describing individual tags is optional, and shows up beside them while you tag. Click a
            section's or a field's heading to fold it away.
          </p>
        </Card>

        <div className="mt-10 flex flex-col gap-10">
          {LEADING_SECTIONS.map((key) => (
            <Section key={key} {...sectionProps(key)} title={PLAN_PROMPTS[key].title}>
              <p className="text-text-muted">{PLAN_PROMPTS[key].prompt}</p>
              <PlanTextBox
                id={`section-${key}`}
                value={plan[key]}
                placeholder={PLAN_PROMPTS[key].placeholder}
                onSave={(value) => updatePlan.mutate({ [key]: value })}
              />
            </Section>
          ))}

          {adherence && (
            <Section {...sectionProps('adherence')} title="What counts as adherent">
              <p className="text-text-muted">
                Adherence is the field that decides whether a paper survives the review, so it is
                worth being exact about its three levels. This is the judgement that drifts most as
                a long review goes on.
              </p>
              <FieldBlock
                field={adherence}
                onSaveField={(fieldId, description) =>
                  describeField.mutate({ fieldId, description })
                }
                onSaveOption={saveOption}
              />
            </Section>
          )}

          {otherFields.length > 0 && (
            <Section {...sectionProps('fields')} title="What the fields and tags mean">
              <p className="text-text-muted">
                One block per field, generated from this review's own fields and tags, so a tag you
                add later turns up here on its own. Each tag's weight is shown beside it; the
                reasoning behind the numbers belongs in the section above.
              </p>
              <div className="flex flex-col gap-4">
                {otherFields.map((field) => (
                  <FieldBlock
                    key={field.id}
                    field={field}
                    onSaveField={(fieldId, description) =>
                      describeField.mutate({ fieldId, description })
                    }
                    onSaveOption={saveOption}
                    fold={{
                      collapsed: isCollapsed(fieldFoldId(field.id)),
                      onToggle: () => toggle(fieldFoldId(field.id)),
                    }}
                  />
                ))}
              </div>
            </Section>
          )}

          <Section {...sectionProps('other')} title={PLAN_PROMPTS.other.title}>
            <p className="text-text-muted">{PLAN_PROMPTS.other.prompt}</p>
            <PlanTextBox
              id="section-other"
              value={plan.other}
              placeholder={PLAN_PROMPTS.other.placeholder}
              onSave={(value) => updatePlan.mutate({ other: value })}
            />
          </Section>
        </div>
      </div>
    </div>
  )
}

/** Whether a tag with this id sits anywhere in the field's tree. */
function containsOption(field: TagField, optionId: number): boolean {
  const walk = (options: TagOption[]): boolean =>
    options.some((o) => o.id === optionId || walk(o.children))
  return walk(field.options)
}
