export interface Project {
  id: number
  name: string
  created_at: string
  updated_at: string
  last_viewed_paper_id: number | null
  paper_count: number
  plan_filled: number
  plan_total: number
}

export interface TagOption {
  id: number
  value: string
  position: number
  weight: number
  description: string | null
  children: TagOption[]
}

export interface TagField {
  id: number
  name: string
  is_protected: boolean
  position: number
  description: string | null
  options: TagOption[]
}

/** The keys of the review plan's written sections, in display order. */
export type PlanSection = 'purpose' | 'scope' | 'search' | 'weights' | 'other'

export interface ReviewPlan {
  project_id: number
  project_name: string
  purpose: string | null
  scope: string | null
  search: string | null
  weights: string | null
  other: string | null
  fields: TagField[]
  filled: number
  total: number
}

export interface PaperListItem {
  id: number
  title: string
  doi: string | null
  authors: string | null
  year: number | null
  /** The journal or venue. */
  source_title: string | null
  order_index: number
  filled_field_count: number
  total_field_count: number
  notes: string
  rating: number | null
  score: number
  /** Tagged Adherence > Insufficient, or a subtopic of it. */
  insufficient_adherence: boolean
  /** Every tag the paper carries, at any depth. */
  tag_option_ids: number[]
  source: PaperSource
  /** The spreadsheet import it came in with; null if added by hand or imported before files were recorded. */
  import_batch_id: number | null
}

export type PaperSource = 'xlsx_import' | 'crossref_doi' | 'crossref_title' | 'manual'

export type HighlightField = 'title' | 'abstract'

export interface Highlight {
  id: string
  field: HighlightField
  start: number
  end: number
}

export interface PaperDetail {
  id: number
  project_id: number
  title: string
  abstract: string | null
  doi: string | null
  authors: string | null
  year: number | null
  source_title: string | null
  notes: string
  source: PaperSource
  order_index: number
  tags: Record<number, number[]>
  rating: number | null
  score: number
  highlights: Highlight[]
}

export interface DuplicateInfo {
  is_duplicate: boolean
  reason: 'doi' | 'title' | null
  matched_paper_id: number | null
  matched_title: string | null
}

export interface PaperCreateResult {
  paper: PaperDetail | null
  duplicate: DuplicateInfo | null
}

export interface ImportPreviewRow {
  row_index: number
  title: string
  abstract: string | null
  doi: string | null
  authors: string | null
  year: number | null
  source_title: string | null
  raw_metadata: Record<string, unknown>
  is_duplicate: boolean
  duplicate_reason: 'doi' | 'title' | null
  matched_paper_id: number | null
  matched_title: string | null
  /** The paper already in the review that a duplicate matches; empty for a repeat within the file. */
  matched_doi: string | null
  matched_authors: string | null
  matched_year: number | null
  default_action: 'add' | 'skip'
}

export interface ImportPreviewResponse {
  rows: ImportPreviewRow[]
  new_count: number
  duplicate_count: number
  /** The uploaded file's name, handed back with the commit. */
  file_name: string | null
}

export interface ImportCommitResponse {
  added_count: number
  skipped_count: number
  paper_ids: number[]
}

export interface LookupCandidate {
  title: string
  doi: string | null
  abstract: string | null
  abstract_available: boolean
  authors: string | null
  year: number | null
  source_title: string | null
  score: number | null
  raw_metadata: Record<string, unknown>
  duplicate: DuplicateInfo
}

export interface ApiErrorBody {
  detail?: string | { message: string; affected_paper_ids?: number[] }
}

export interface TagDistributionEntry {
  field_id: number
  field_name: string
  option_id: number
  option_path: string
  weight: number
  count: number
}

export interface DashboardStats {
  total_papers: number
  /** Papers not tagged Insufficient for Adherence; what fully_tagged_count is out of. */
  in_review_count: number
  fully_tagged_count: number
  rated_count: number
  with_notes_count: number
  average_rating: number | null
  average_score: number
  max_rating: number
  max_score: number
  tag_distribution: TagDistributionEntry[]
  top_papers: PaperListItem[]
}

/**
 * Papers grouped by where they came from: one group per spreadsheet
 * ("file:<id>"), plus "earlier" for imports from before files were recorded
 * and "single" for papers added one by one. In the order they are shown.
 */
export interface PaperGroup {
  key: string
  /** The reviewer's alias if there is one, else `default_label`. */
  label: string
  alias: string | null
  /** The group's own name: the file it came from, or what kind of group it is. */
  default_label: string
  kind: 'earlier' | 'file' | 'single'
  imported_at: string | null
  paper_ids: number[]
}

export interface DashboardGroup {
  key: string
  label: string
  alias: string | null
  default_label: string
  kind: 'earlier' | 'file' | 'single'
  stats: DashboardStats
}
