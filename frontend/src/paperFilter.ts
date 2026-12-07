import type { PaperListItem, TagField, TagOption } from './types'

/** Papers with a DOI, without one, or either. */
export type DoiFilter = 'any' | 'with' | 'without'

export const DOI_FILTERS: { value: DoiFilter; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'with', label: 'With a DOI' },
  { value: 'without', label: 'Without a DOI' },
]

/**
 * What the workspace's papers are narrowed down to. An empty text, a null
 * year or 'any' means "any". Like the order, a way of looking at the review
 * rather than part of it, so it stays in the browser.
 */
export type PaperFilter = {
  title: string
  /** Searched on the server; see `compileFilter`'s `abstractMatches`. */
  abstract: string
  author: string
  journal: string
  yearFrom: number | null
  yearTo: number | null
  doi: DoiFilter
  tagIds: number[]
}

export const NO_FILTER: PaperFilter = {
  title: '',
  abstract: '',
  author: '',
  journal: '',
  yearFrom: null,
  yearTo: null,
  doi: 'any',
  tagIds: [],
}

/** A filter read back from storage, with anything malformed dropped. */
export function readFilter(value: unknown): PaperFilter {
  const stored = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const text = (x: unknown) => (typeof x === 'string' ? x : '')
  const year = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) ? x : null)
  return {
    title: text(stored.title),
    abstract: text(stored.abstract),
    author: text(stored.author),
    journal: text(stored.journal),
    yearFrom: year(stored.yearFrom),
    yearTo: year(stored.yearTo),
    // A filter saved before this criterion existed has none: 'any'.
    doi: DOI_FILTERS.some((choice) => choice.value === stored.doi) ? (stored.doi as DoiFilter) : 'any',
    tagIds: Array.isArray(stored.tagIds)
      ? stored.tagIds.filter((id): id is number => typeof id === 'number')
      : [],
  }
}

/**
 * Text as it is compared: without case or accents, so "muller" finds
 * "Müller" and "Mueller" stays itself.
 */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

/** A tag as the filter offers and names it. */
export type TagChoice = { id: number; fieldId: number; fieldName: string; label: string }

/** Every tag of every field, named by its path, in the order the fields list them. */
export function tagChoices(fields: TagField[]): TagChoice[] {
  const choices: TagChoice[] = []
  for (const field of fields) {
    const walk = (options: TagOption[], path: string[]) => {
      for (const option of options) {
        const here = [...path, option.value]
        choices.push({ id: option.id, fieldId: field.id, fieldName: field.name, label: here.join(' › ') })
        walk(option.children, here)
      }
    }
    walk(field.options, [])
  }
  return choices
}

/** A tag's id with all of its subtopics' ids, at any depth. */
function withSubtopics(option: TagOption): number[] {
  return [option.id, ...option.children.flatMap(withSubtopics)]
}

/**
 * The filter ready to test papers with: how many criteria are set, the tags
 * it names (leaving out any since deleted), and the test itself.
 *
 * A paper has to meet every criterion set. Text matches anywhere in the
 * title, authors or journal. A year range keeps only papers with a year in
 * it, ends included. A DOI counts as there when it is not blank. Tags are grouped by field: a paper needs one of the
 * chosen tags from each field tags were chosen from -- so two domains means
 * either domain, while a domain and an adherence level means both. A tag also
 * stands for its subtopics, so choosing Medicine finds a paper tagged only
 * Oncology beneath it.
 *
 * Abstracts are not in the list, so their text is searched on the server and
 * `abstractMatches` is its answer: the papers whose abstract contains it.
 * Until the first answer for a search arrives it is null, and the abstract is
 * not held against any paper yet -- the list narrows when the answer comes,
 * rather than emptying while it is on its way.
 */
export function compileFilter(
  filter: PaperFilter,
  fields: TagField[],
  abstractMatches: Set<number> | null = null
) {
  const options = new Map<number, { option: TagOption; fieldId: number }>()
  for (const field of fields) {
    const walk = (list: TagOption[]) => {
      for (const option of list) {
        options.set(option.id, { option, fieldId: field.id })
        walk(option.children)
      }
    }
    walk(field.options)
  }
  const choices = new Map(tagChoices(fields).map((choice) => [choice.id, choice]))
  const tags = filter.tagIds.flatMap((id) => choices.get(id) ?? [])

  const accepted = new Map<number, Set<number>>()
  for (const tag of tags) {
    const set = accepted.get(tag.fieldId) ?? new Set<number>()
    for (const id of withSubtopics(options.get(tag.id)!.option)) set.add(id)
    accepted.set(tag.fieldId, set)
  }

  const title = fold(filter.title)
  const abstract = filter.abstract.trim() !== ''
  const author = fold(filter.author)
  const journal = fold(filter.journal)
  const { yearFrom, yearTo } = filter
  const yearSet = yearFrom !== null || yearTo !== null
  const { doi } = filter
  const active =
    [title, abstract, author, journal].filter(Boolean).length +
    (yearSet ? 1 : 0) +
    (doi !== 'any' ? 1 : 0) +
    tags.length

  function matches(paper: PaperListItem): boolean {
    if (title && !fold(paper.title).includes(title)) return false
    if (abstract && abstractMatches && !abstractMatches.has(paper.id)) return false
    if (author && !fold(paper.authors ?? '').includes(author)) return false
    if (journal && !fold(paper.source_title ?? '').includes(journal)) return false
    if (yearSet) {
      if (paper.year === null) return false
      if (yearFrom !== null && paper.year < yearFrom) return false
      if (yearTo !== null && paper.year > yearTo) return false
    }
    if (doi !== 'any' && (doi === 'with') !== Boolean(paper.doi?.trim())) return false
    for (const ids of accepted.values()) {
      if (!paper.tag_option_ids.some((id) => ids.has(id))) return false
    }
    return true
  }

  return { active, tags, matches }
}
