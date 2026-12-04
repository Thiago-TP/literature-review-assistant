import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import { SECTION_HEADING_GAP, SectionHeading, Textarea } from './ui'

/** How long typing has to pause before what was typed is saved. */
const SAVE_DELAY_MS = 800

type Props = {
  paperId: number
  notes: string
  /** Takes the paper explicitly: a save can land after the workspace has moved on. */
  onSave: (paperId: number, value: string) => void
}

/**
 * The notes on one paper: always editable, saved as they are written.
 *
 * Previously an Edit/OK toggle, which lost whatever was typed the moment the
 * reviewer clicked another paper without pressing OK first. Like the review
 * plan boxes, there is now nothing to remember to save.
 */
export default function NotesPanel(props: Props) {
  // One editor per paper. Its draft and its pending save belong to that paper
  // alone, and moving to another paper unmounts it, which is what saves
  // anything still unsaved -- to the paper it was written on.
  return <NotesEditor key={props.paperId} {...props} />
}

function NotesEditor({ paperId, notes, onSave }: Props) {
  const [draft, setDraft] = useState(notes)
  const [justSaved, setJustSaved] = useState(false)

  // Refs rather than state for what the saves read, because the last save
  // runs as the editor unmounts, from a closure created when it mounted.
  // The prop `notes` is deliberately not followed after mount: it also
  // changes right after our own save, once the paper refetches, and adopting
  // it would stomp on text typed in the meantime.
  const draftRef = useRef(notes)
  const savedRef = useRef(notes)
  const onSaveRef = useRef(onSave)
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    onSaveRef.current = onSave
  })

  /** Saves the draft if it differs from what was last saved; says whether it did. */
  function saveNow(): boolean {
    clearTimeout(timerRef.current)
    timerRef.current = undefined
    if (draftRef.current === savedRef.current) return false
    savedRef.current = draftRef.current
    onSaveRef.current(paperId, draftRef.current)
    return true
  }

  // Leaving the paper by any route -- a tile, the arrows, Go to #, another
  // page, the browser's back button -- saves what is still pending. Blur
  // alone would miss the routes that unmount the box without moving focus.
  // saveNow only reads refs, so the mount-time closure is not stale.
  useEffect(() => () => void saveNow(), []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!justSaved) return
    const timer = setTimeout(() => setJustSaved(false), 2000)
    return () => clearTimeout(timer)
  }, [justSaved])

  function handleChange(value: string) {
    setDraft(value)
    draftRef.current = value
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      if (saveNow()) setJustSaved(true)
    }, SAVE_DELAY_MS)
  }

  function handleBlur() {
    if (saveNow()) setJustSaved(true)
  }

  return (
    <div>
      <div className={`flex min-h-8 items-center justify-between ${SECTION_HEADING_GAP}`}>
        <SectionHeading>Your notes</SectionHeading>
        {justSaved && (
          <span className="flex items-center gap-1 text-xs text-text-muted" role="status">
            <Check size={12} /> Saved
          </span>
        )}
      </div>
      <Textarea
        rows={4}
        aria-label="Your notes"
        placeholder="Write your notes about this paper..."
        value={draft}
        onChange={(e) => handleChange(e.target.value)}
        onBlur={handleBlur}
      />
    </div>
  )
}
