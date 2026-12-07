import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardList,
  FilePlus,
  Filter,
  Layers,
  LayoutDashboard,
  UploadCloud,
  X,
} from 'lucide-react'
import { useProject, useRememberLastViewed } from '../hooks/useProjects'
import {
  usePaper,
  usePaperGroups,
  useAbstractSearch,
  useGroupMutations,
  usePapers,
  usePrefetchAdjacentPapers,
  useHighlights,
  useRating,
  useToggleTag,
  useUpdatePaper,
} from '../hooks/usePapers'
import { useTagFields } from '../hooks/useTagFields'
import ProgressOverview from '../components/ProgressOverview'
import PaperNav from '../components/PaperNav'
import PaperDisplay from '../components/PaperDisplay'
import TagFieldPanel from '../components/TagFieldPanel'
import NotesPanel from '../components/NotesPanel'
import FieldManagementPanel from '../components/FieldManagementPanel'
import ResizableColumns from '../components/ResizableColumns'
import PaperFilterPanel from '../components/PaperFilterPanel'
import BulkImportModal from '../components/BulkImportModal'
import AddPaperModal from '../components/AddPaperModal'
import StarRating from '../components/StarRating'
import {
  Button,
  Card,
  EmptyState,
  Label,
  SECTION_HEADING_GAP,
  SectionHeading,
  Select,
  Spinner,
  StepBadge,
} from '../components/ui'
import ThemeToggle from '../components/ThemeToggle'
import HelpLink from '../components/HelpLink'
import { usePersistentState } from '../hooks/usePersistentState'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { groupHint, ratingHint, scoreHint, scorePartsForPaper, trimScale } from '../format'
import { MAX_RATING } from '../constants'
import { isPaperOrder, PAPER_ORDERS, sortPapers, type PaperOrder } from '../paperOrder'
import { compileFilter, NO_FILTER, readFilter, type PaperFilter } from '../paperFilter'

export default function ReviewWorkspacePage() {
  const { projectId: projectIdParam } = useParams()
  const projectId = Number(projectIdParam)

  const { data: project } = useProject(projectId)
  const { data: papersAsAdded, isLoading: papersLoading } = usePapers(projectId)
  const [storedOrder, setPaperOrder] = usePersistentState<PaperOrder>(
    `paperOrder:${projectId}`,
    'added'
  )
  const paperOrder = isPaperOrder(storedOrder) ? storedOrder : 'added'

  // Progress split by the spreadsheet papers came from, for a review built
  // from exports already divided by theme. Offered once there is more than
  // one group to split into; remembered per review.
  const { data: paperGroups } = usePaperGroups(projectId)
  const groupMutations = useGroupMutations(projectId)
  const [splitStored, setSplitByFile] = usePersistentState(`splitProgressByFile:${projectId}`, false)
  const canSplit = (paperGroups?.length ?? 0) > 1
  const split = splitStored && canSplit
  const groupRank = useMemo(
    () => new Map((paperGroups ?? []).flatMap((g, rank) => g.paper_ids.map((id) => [id, rank] as const))),
    [paperGroups]
  )

  // Sorted here, once, so the tiles, previous/next, the arrow keys,
  // "Paper N of M" and Go to # all walk the same order. Split by file, that
  // walk goes a file at a time, in the chosen order within each: a theme is
  // finished before the next begins. A paper the groups have not caught up
  // with yet goes last.
  const sortedPapers = useMemo(() => {
    if (!papersAsAdded) return papersAsAdded
    const sorted = sortPapers(papersAsAdded, paperOrder)
    if (!split) return sorted
    const last = groupRank.size
    return sorted.sort((a, b) => (groupRank.get(a.id) ?? last) - (groupRank.get(b.id) ?? last))
  }, [papersAsAdded, paperOrder, split, groupRank])
  const { data: fields } = useTagFields(projectId)
  const rememberLastViewed = useRememberLastViewed(projectId)
  const updatePaper = useUpdatePaper(projectId)
  const toggleTag = useToggleTag(projectId)
  const rating = useRating(projectId)
  const highlights = useHighlights(projectId)

  const [currentPaperId, setCurrentPaperId] = useState<number | null>(null)
  const [showImportModal, setShowImportModal] = useState(false)
  const [showAddPaperModal, setShowAddPaperModal] = useState(false)
  // Whether the nudge towards the review plan has been waved away. A display
  // preference, not part of the review, so it stays on this machine.
  const [planHintDismissed, setPlanHintDismissed] = usePersistentState(
    `planHintDismissed:${projectId}`,
    false
  )

  // The filter narrows the same walk down to the papers that match it. Kept
  // per review like the order; the panel showing it is open or not per visit.
  const [storedFilter, setFilter] = usePersistentState<PaperFilter>(
    `paperFilter:${projectId}`,
    NO_FILTER
  )
  const filter = useMemo(() => readFilter(storedFilter), [storedFilter])

  // The filter panel belongs to the progress box. Folding the box hides it
  // along with the grid, though the Filter button stays on and unfolding
  // brings both back. Turning the filter on while the box is folded shows the
  // panel alone, without unfolding the grid; folding or unfolding the box
  // ends that.
  const [progressCollapsed, setProgressCollapsed] = usePersistentState(
    'progressOverviewCollapsed',
    false
  )
  const [filterOpen, setFilterOpen] = useState(false)
  const [filterShownFolded, setFilterShownFolded] = useState(false)
  const filterVisible = filterOpen && (!progressCollapsed || filterShownFolded)
  function toggleProgress() {
    setProgressCollapsed((collapsed) => !collapsed)
    setFilterShownFolded(false)
  }
  function toggleFilter() {
    // A click on a filter that is on but hidden by the fold shows it, rather
    // than turning it off unseen.
    if (filterVisible) {
      setFilterOpen(false)
      return
    }
    setFilterOpen(true)
    if (progressCollapsed) setFilterShownFolded(true)
  }
  // Abstracts are searched on the server, once typing pauses. A search that
  // fails is left out of the filter rather than emptying the list, and the
  // box says so.
  const abstractText = useDebouncedValue(filter.abstract.trim(), 250)
  const abstractSearch = useAbstractSearch(projectId, abstractText)
  const abstractMatches = useMemo(
    () =>
      abstractText && abstractSearch.data && !abstractSearch.isError
        ? new Set(abstractSearch.data.paper_ids)
        : null,
    [abstractText, abstractSearch.data, abstractSearch.isError]
  )
  // The answer is for the text in the box, not one left over from before it.
  const abstractReady = abstractMatches !== null && !abstractSearch.isPlaceholderData
  const abstractStatus: 'idle' | 'searching' | 'failed' =
    filter.abstract.trim() === ''
      ? 'idle'
      : abstractSearch.isError
        ? 'failed'
        : abstractText !== filter.abstract.trim() || abstractSearch.isFetching
          ? 'searching'
          : 'idle'
  const compiled = useMemo(
    () => fields && compileFilter(filter, fields, abstractMatches),
    [filter, fields, abstractMatches]
  )
  const filtering = !!compiled && compiled.active > 0
  const matching = useMemo(
    () => (sortedPapers && compiled && filtering ? sortedPapers.filter(compiled.matches) : sortedPapers),
    [sortedPapers, compiled, filtering]
  )
  // What is walked: the matches, plus the open paper if it no longer matches.
  // Tagging a paper can take it out of the filter, and it would be no help to
  // have it vanish mid-work; it goes once the reviewer moves on.
  const papers = useMemo(() => {
    if (!sortedPapers || !matching || !filtering) return sortedPapers
    const ids = new Set(matching.map((p) => p.id))
    return sortedPapers.filter((p) => ids.has(p.id) || p.id === currentPaperId)
  }, [sortedPapers, matching, filtering, currentPaperId])
  // The year boxes are held to the years the review's papers span -- all of
  // them, not just those the filter leaves -- so the range on offer does not
  // shrink as it is narrowed.
  const yearBounds = useMemo(() => {
    const years = (sortedPapers ?? []).flatMap((p) => (p.year === null ? [] : [p.year]))
    return years.length > 0 ? { min: Math.min(...years), max: Math.max(...years) } : null
  }, [sortedPapers])
  const outsideFilterId =
    filtering && currentPaperId !== null && !matching?.some((p) => p.id === currentPaperId)
      ? currentPaperId
      : null

  // Settle on a paper whenever there are papers but none open. Deliberately
  // not a run-once-on-mount effect: a project that was empty when the
  // workspace mounted -- a brand new review, which is every review right
  // after it is created -- would otherwise stay on no paper once the import
  // landed, leaving the reviewer to click a tile to start. It also recovers
  // when the open paper is deleted out from under us.
  useEffect(() => {
    if (!project || !sortedPapers || sortedPapers.length === 0) return
    if (currentPaperId !== null && sortedPapers.some((paper) => paper.id === currentPaperId)) return
    const candidate =
      sortedPapers.find((paper) => paper.id === project.last_viewed_paper_id) ??
      matching?.[0] ??
      sortedPapers[0]
    setCurrentPaperId(candidate.id)
  }, [project, sortedPapers, matching, currentPaperId])

  const { data: paper, isPlaceholderData } = usePaper(projectId, currentPaperId)
  const currentIndex = papers?.findIndex((p) => p.id === currentPaperId) ?? -1

  usePrefetchAdjacentPapers(projectId, papers, currentIndex)

  // While the next paper loads we keep the previous one on screen rather than
  // blanking the workspace. Fade it and lock it so a click can't land a rating
  // or a tag on the paper being navigated away from.
  const staleClass = isPlaceholderData ? 'pointer-events-none opacity-50 transition-opacity' : 'transition-opacity'

  function goToPaperId(paperId: number) {
    setCurrentPaperId(paperId)
    rememberLastViewed(paperId)
  }

  // Changing the filter is asking to see what matches, so if the open paper
  // does not, go to the first that does. Only on a change the reviewer makes:
  // a paper leaving the filter because it was tagged stays put (see above).
  // An abstract search counts once its answer is in, not as it is typed:
  // judged on the previous term's answer, the jump could land on a paper the
  // new one rules out.
  const filterKey = JSON.stringify([
    { ...filter, abstract: '' },
    abstractReady ? abstractText : null,
  ])
  const appliedFilterKey = useRef(filterKey)
  useEffect(() => {
    if (appliedFilterKey.current === filterKey) return
    appliedFilterKey.current = filterKey
    if (!matching || matching.length === 0 || currentPaperId === null) return
    if (!matching.some((p) => p.id === currentPaperId)) goToPaperId(matching[0].id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, matching])

  function goToIndex(index: number) {
    if (!papers || index < 0 || index >= papers.length) return
    goToPaperId(papers[index].id)
  }

  // Left/right arrows step through papers, mirroring the "<" and ">" buttons.
  // Skipped while typing, while a modal is open, for modified presses, and
  // for a key a focused control has already used (the column divider moves
  // with the arrows), so they never steal a keystroke meant for something else.
  const modalOpen = showImportModal || showAddPaperModal
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      if (event.defaultPrevented) return
      if (event.metaKey || event.ctrlKey || event.altKey || modalOpen) return
      const target = event.target as HTMLElement | null
      if (target?.isContentEditable) return
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (!papers || currentIndex < 0) return

      const next = currentIndex + (event.key === 'ArrowRight' ? 1 : -1)
      if (next < 0 || next >= papers.length) return
      event.preventDefault()
      setCurrentPaperId(papers[next].id)
      rememberLastViewed(papers[next].id)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [papers, currentIndex, modalOpen, rememberLastViewed])

  if (!project || papersLoading || !fields) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner className="h-6 w-6 text-text-muted" />
      </div>
    )
  }

  const planIncomplete = project.plan_filled < project.plan_total
  // Only nag about a plan that is entirely untouched, and only until it is
  // waved away once. A partly written plan already has the header dot.
  const showPlanHint = project.plan_filled === 0 && !planHintDismissed

  return (
    <div>
      <nav className="flex items-center justify-between border-b border-border px-8 py-4">
        <div className="flex items-center gap-3">
          <Link to="/" className="text-text-muted hover:text-text" aria-label="Back to reviews">
            <ArrowLeft size={18} />
          </Link>
          <span className="font-serif text-lg text-text">{project.name}</span>
        </div>
        <div className="flex items-center gap-2">
          <Link to={`/projects/${projectId}/dashboard`}>
            <Button variant="secondary">
              <LayoutDashboard size={15} /> Dashboard
            </Button>
          </Link>
          <Button variant="secondary" onClick={() => setShowImportModal(true)}>
            <UploadCloud size={15} /> Import spreadsheet
          </Button>
          <Button variant="secondary" onClick={() => setShowAddPaperModal(true)}>
            <FilePlus size={15} /> Add paper
          </Button>
          <Link to={`/projects/${projectId}/plan`}>
            <Button variant="secondary">
              <ClipboardList size={15} /> Review plan
              {planIncomplete && (
                <span
                  className="ml-0.5 h-1.5 w-1.5 rounded-full bg-danger"
                  aria-label="incomplete"
                />
              )}
            </Button>
          </Link>
          <HelpLink />
          <ThemeToggle />
        </div>
      </nav>

      {/* The full width of the window, not a centred column: abstracts and
          tag lists both run long, and the columns below share out the room. */}
      <div className="px-8 py-8">
      {showPlanHint && (
        <div className="mb-6 flex items-center justify-between gap-3 rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
          <span className="flex items-center gap-2">
            <AlertTriangle size={15} className="shrink-0" />
            This review has no plan yet. Writing down what you are looking for, and what makes a
            paper adherent, keeps your judgements consistent to the last paper.
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <Link to={`/projects/${projectId}/plan`}>
              <Button variant="ghost" className="!px-2 !py-1 text-danger">
                Write it
              </Button>
            </Link>
            <Button
              variant="ghost"
              aria-label="Dismiss"
              className="!px-2 !py-1 text-danger"
              onClick={() => setPlanHintDismissed(true)}
            >
              <X size={14} />
            </Button>
          </span>
        </div>
      )}
      {sortedPapers && sortedPapers.length === 0 ? (
        // An empty review has only this to show, which reads better centred.
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 md:grid-cols-[1fr_auto]">
          <EmptyState
            title="No papers in this review yet"
            description="Import a spreadsheet (.xlsx or .csv) or add individual papers by DOI, title, or manually."
            action={
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setShowImportModal(true)}>
                  <UploadCloud size={15} /> Import spreadsheet
                </Button>
                <Button variant="primary" onClick={() => setShowAddPaperModal(true)}>
                  <FilePlus size={15} /> Add paper
                </Button>
              </div>
            }
          />
          <Card className="w-full p-5 md:w-80">
            <SectionHeading as="h2" className={SECTION_HEADING_GAP}>
              How it works
            </SectionHeading>
            <div className="flex flex-col gap-4">
              <div className="flex items-start gap-3">
                <StepBadge n={1} tone="a" />
                <div>
                  <p className="text-sm font-medium text-text">Add papers</p>
                  <p className="text-xs text-text-muted">Import a spreadsheet or search by DOI/title.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <StepBadge n={2} tone="b" />
                <div>
                  <p className="text-sm font-medium text-text">Review one at a time</p>
                  <p className="text-xs text-text-muted">Read the abstract, assign tags, write notes.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <StepBadge n={3} tone="c" />
                <div>
                  <p className="text-sm font-medium text-text">Progress saved</p>
                  <p className="text-xs text-text-muted">Everything is saved automatically.</p>
                </div>
              </div>
            </div>
          </Card>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <Card className="p-5">
            <ProgressOverview
              papers={papers ?? []}
              currentPaperId={currentPaperId}
              onSelect={goToPaperId}
              collapsed={progressCollapsed}
              onToggleCollapsed={toggleProgress}
              outsideFilterId={outsideFilterId}
              filtered={filtering}
              groups={
                split
                  ? paperGroups?.map((group) => ({
                      key: group.key,
                      label: group.label,
                      alias: group.alias,
                      defaultLabel: group.default_label,
                      title: groupHint(group),
                      ids: new Set(group.paper_ids),
                    }))
                  : undefined
              }
              onRenameGroup={(key, alias) => groupMutations.nameGroup.mutate({ key, alias })}
              onReorderGroups={(keys) => groupMutations.reorderGroups.mutate(keys)}
              controls={
                <div className="flex flex-wrap items-center gap-3">
                  {/* Said out loud while a filter is on, folded panel or not,
                      so a short list is never mistaken for the whole review. */}
                  {filtering && (
                    <span className="flex items-center gap-1 text-xs text-text-muted">
                      Showing {matching?.length ?? 0} of {sortedPapers?.length ?? 0}
                      <Button
                        variant="ghost"
                        className="!px-2 !py-1 text-xs"
                        onClick={() => setFilter(NO_FILTER)}
                      >
                        Clear filters
                      </Button>
                    </span>
                  )}
                  {canSplit && (
                    <Button
                      variant={split ? 'toggled' : 'secondary'}
                      aria-pressed={split}
                      className="!px-2 !py-1 text-xs"
                      title="Show progress file by file, and go through one file's papers before the next's"
                      onClick={() => setSplitByFile((value) => !value)}
                    >
                      <Layers size={13} /> Split by file
                    </Button>
                  )}
                  <Button
                    variant={filterOpen ? 'toggled' : 'secondary'}
                    aria-expanded={filterVisible}
                    className="!px-2 !py-1 text-xs"
                    onClick={toggleFilter}
                  >
                    <Filter size={13} /> Filter
                    {filtering && ` (${compiled?.active})`}
                  </Button>
                  <label className="flex items-center gap-1.5 text-xs text-text-muted">
                    Order
                    <Select
                      value={paperOrder}
                      onChange={(e) => {
                        if (isPaperOrder(e.target.value)) setPaperOrder(e.target.value)
                      }}
                      title="The order papers are shown and stepped through in. Papers with no year come last when ordering by year."
                    >
                      {PAPER_ORDERS.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>
              }
              below={
                filterVisible &&
                compiled && (
                  <PaperFilterPanel
                    filter={filter}
                    onChange={setFilter}
                    fields={fields}
                    chosenTags={compiled.tags}
                    years={yearBounds}
                    abstractStatus={abstractStatus}
                  />
                )
              }
            />
          </Card>

          {/* The paper on the left, its tags and the fields behind them on
              the right, with the split between them the reviewer's to move:
              a long abstract wants the room, and so does a long list of tags. */}
          <ResizableColumns
            storageKey="workspaceFieldsColumnShare"
            sideLabel="fields"
            main={
              paper && (
                <>
                  <Card className="p-5">
                    <PaperNav currentIndex={currentIndex} total={papers?.length ?? 0} onGoTo={goToIndex} />
                    <div className={staleClass}>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-border py-3">
                        <div className="flex items-center gap-2">
                          <Label>Your rating</Label>
                          <StarRating
                            rating={paper.rating}
                            title={ratingHint(paper.rating)}
                            onChange={(value) => rating.mutate({ paperId: paper.id, rating: value })}
                          />
                          {paper.rating !== null && (
                            <span className="text-xs text-text-muted" title={ratingHint(paper.rating)}>
                              {paper.rating}/{trimScale(MAX_RATING)}
                            </span>
                          )}
                        </div>
                        {/* The workspace has the whole tag tree to hand, so this
                            hover can name which tag contributed what, rather than
                            only splitting tags from rating. */}
                        <p
                          className="text-sm text-text-muted"
                          title={scoreHint(
                            paper.score,
                            scorePartsForPaper(paper.tags, paper.rating, fields)
                          )}
                        >
                          Score: <span className="font-semibold text-text">{paper.score}</span>
                        </p>
                      </div>
                      <div className="mt-4">
                        <PaperDisplay
                          paper={paper}
                          onAddHighlight={(field, start, end) =>
                            highlights.add.mutate({ paperId: paper.id, field, start, end })
                          }
                          onRemoveHighlight={(highlightId) =>
                            highlights.remove.mutate({ paperId: paper.id, highlightId })
                          }
                          onClearHighlights={() => highlights.clear.mutate({ paperId: paper.id })}
                        />
                      </div>
                    </div>
                  </Card>

                  <Card className={`p-5 ${staleClass}`}>
                    <NotesPanel
                      paperId={paper.id}
                      notes={paper.notes}
                      onSave={(paperId, notes) => updatePaper.mutate({ paperId, payload: { notes } })}
                    />
                  </Card>
                </>
              )
            }
            side={
              <>
                {paper && (
                  // Faded and locked with the paper while the next one loads,
                  // so a click cannot tag the paper being left.
                  <Card className={`p-5 ${staleClass}`}>
                    <TagFieldPanel
                      fields={fields}
                      paper={paper}
                      onToggle={(_fieldId, optionId, checked) =>
                        toggleTag.mutate({ paperId: paper.id, optionId, assign: checked })
                      }
                    />
                  </Card>
                )}
                <FieldManagementPanel projectId={projectId} fields={fields} />
              </>
            }
          />
        </div>
      )}
      </div>

      {showImportModal && (
        <BulkImportModal projectId={projectId} onClose={() => setShowImportModal(false)} />
      )}
      {showAddPaperModal && (
        <AddPaperModal projectId={projectId} onClose={() => setShowAddPaperModal(false)} />
      )}
    </div>
  )
}
