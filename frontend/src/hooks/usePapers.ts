import { useEffect } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { papersApi, type PaperCreatePayload } from '../api/papers'
import type { HighlightField, PaperGroup } from '../types'
import type { PaperDetail, PaperListItem } from '../types'

/**
 * A fetched paper stays usable for this long without a refetch. Mutations
 * invalidate it explicitly, so this only affects revisiting a paper you have
 * already seen -- which is exactly what stepping back and forth does.
 */
const PAPER_STALE_TIME_MS = 30_000

export function usePapers(projectId: number) {
  return useQuery({ queryKey: ['projects', projectId, 'papers'], queryFn: () => papersApi.list(projectId) })
}

/**
 * The review's papers by the spreadsheet each came from. Under the papers
 * key, so an import, an added or deleted paper -- anything that refreshes the
 * list -- refreshes the groups too.
 */
export function usePaperGroups(projectId: number) {
  return useQuery({
    queryKey: ['projects', projectId, 'papers', 'groups'],
    queryFn: () => papersApi.groups(projectId),
  })
}

/**
 * The ids of the papers whose abstract contains `text` -- asked of the
 * server, which keeps abstracts searchable without case or accents, so they
 * never have to travel with the list. Nothing is asked for a blank `text`.
 *
 * The previous answer stays while the next is fetched, so narrowing a search
 * a letter at a time never flashes an empty list in between. Under the papers
 * key, so papers added or removed refresh it.
 */
export function useAbstractSearch(projectId: number, text: string) {
  return useQuery({
    queryKey: ['projects', projectId, 'papers', 'search', text],
    queryFn: () => papersApi.searchAbstracts(projectId, text),
    enabled: text !== '',
    placeholderData: keepPreviousData,
  })
}

export function usePaper(projectId: number, paperId: number | null) {
  return useQuery({
    queryKey: ['projects', projectId, 'papers', paperId],
    queryFn: () => papersApi.get(projectId, paperId as number),
    enabled: paperId !== null,
    // Keep the paper already on screen while the next one loads. Without this
    // every step through the list unmounts the whole workspace for the length
    // of one request, which reads as a flicker when stepping quickly.
    placeholderData: keepPreviousData,
    staleTime: PAPER_STALE_TIME_MS,
  })
}

/**
 * Warms the cache for the papers on either side of `index`, so the next step
 * in either direction renders from cache instead of waiting on a request.
 */
export function usePrefetchAdjacentPapers(
  projectId: number,
  papers: PaperListItem[] | undefined,
  index: number
) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!papers || index < 0) return
    for (const neighbour of [papers[index - 1], papers[index + 1]]) {
      if (!neighbour) continue
      const id = neighbour.id
      queryClient.prefetchQuery({
        queryKey: ['projects', projectId, 'papers', id],
        queryFn: () => papersApi.get(projectId, id),
        staleTime: PAPER_STALE_TIME_MS,
      })
    }
  }, [queryClient, projectId, papers, index])
}

function invalidatePaperQueries(queryClient: ReturnType<typeof useQueryClient>, projectId: number, paperId: number) {
  queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'papers'] })
  queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'papers', paperId] })
  queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'dashboard'] })
}

export function useUpdatePaper(projectId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    // Notes save while they are typed, so two saves of one paper can be in
    // flight together. Sharing a scope runs them one after the other, so an
    // older draft can never be written over a newer one.
    scope: { id: `projects/${projectId}/update-paper` },
    onMutate: async ({ paperId, payload }) => {
      const { notes } = payload
      if (notes === undefined) return
      // Put the notes in the cached paper now. The last save usually happens
      // as the reviewer leaves the paper, and the refetch after it is skipped
      // for a paper no longer on screen, so going back would otherwise show
      // the notes from before the edit. Cancelling first keeps a refetch
      // already in flight from landing on top with older notes.
      const key = ['projects', projectId, 'papers', paperId]
      await queryClient.cancelQueries({ queryKey: key, exact: true })
      queryClient.setQueryData<PaperDetail>(key, (old) => (old ? { ...old, notes } : old))
    },
    mutationFn: ({
      paperId,
      payload,
    }: {
      paperId: number
      payload: { notes?: string; tags?: Record<number, number[]> }
    }) => papersApi.update(projectId, paperId, payload),
    onSuccess: (_data, variables) => invalidatePaperQueries(queryClient, projectId, variables.paperId),
  })
}

export function useToggleTag(projectId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    // Each call only ever asserts one option's assignment state -- never a
    // client-computed full list -- so clicking a topic and a subtopic in
    // quick succession can't have one click's request clobber the other's.
    mutationFn: ({ paperId, optionId, assign }: { paperId: number; optionId: number; assign: boolean }) =>
      assign
        ? papersApi.assignTag(projectId, paperId, optionId)
        : papersApi.unassignTag(projectId, paperId, optionId),
    onSuccess: (_data, variables) => invalidatePaperQueries(queryClient, projectId, variables.paperId),
  })
}

export function useRating(projectId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ paperId, rating }: { paperId: number; rating: number | null }) =>
      rating === null
        ? papersApi.clearRating(projectId, paperId)
        : papersApi.setRating(projectId, paperId, rating),
    onSuccess: (_data, variables) => invalidatePaperQueries(queryClient, projectId, variables.paperId),
  })
}

/**
 * Adding, removing and clearing highlights. Each call states one change
 * rather than posting the whole list, so two quick marks cannot overwrite
 * each other -- the same reason tag toggles work per option.
 */
export function useHighlights(projectId: number) {
  const queryClient = useQueryClient()
  const invalidate = (_data: unknown, variables: { paperId: number }) =>
    invalidatePaperQueries(queryClient, projectId, variables.paperId)

  const add = useMutation({
    mutationFn: ({
      paperId,
      field,
      start,
      end,
    }: {
      paperId: number
      field: HighlightField
      start: number
      end: number
    }) => papersApi.addHighlight(projectId, paperId, field, start, end),
    onSuccess: invalidate,
  })

  const remove = useMutation({
    mutationFn: ({ paperId, highlightId }: { paperId: number; highlightId: string }) =>
      papersApi.removeHighlight(projectId, paperId, highlightId),
    onSuccess: invalidate,
  })

  const clear = useMutation({
    mutationFn: ({ paperId }: { paperId: number }) =>
      papersApi.clearHighlights(projectId, paperId),
    onSuccess: invalidate,
  })

  return { add, remove, clear }
}

export function useCreatePaper(projectId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: PaperCreatePayload) => papersApi.create(projectId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'papers'] })
      queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'dashboard'] })
    },
  })
}

export function useDeletePaper(projectId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (paperId: number) => papersApi.remove(projectId, paperId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'papers'] })
      queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'dashboard'] })
    },
  })
}

/**
 * Naming and ordering the groups progress is split into. Both show at once:
 * the cached groups take the change before the request goes out, and the
 * server's answer -- the groups as they now stand -- replaces it when it
 * comes. The dashboard's split view, which follows the same names and order,
 * is refreshed too.
 */
export function useGroupMutations(projectId: number) {
  const queryClient = useQueryClient()
  const groupsKey = ['projects', projectId, 'papers', 'groups']
  const settle = (groups: PaperGroup[]) => {
    queryClient.setQueryData(groupsKey, groups)
    queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'dashboard', 'groups'] })
  }
  const refetch = () => queryClient.invalidateQueries({ queryKey: groupsKey, exact: true })

  const nameGroup = useMutation({
    mutationFn: ({ key, alias }: { key: string; alias: string }) =>
      papersApi.nameGroup(projectId, key, alias),
    onMutate: async ({ key, alias }) => {
      await queryClient.cancelQueries({ queryKey: groupsKey, exact: true })
      const trimmed = alias.trim() || null
      queryClient.setQueryData<PaperGroup[]>(groupsKey, (groups) =>
        groups?.map((g) =>
          g.key === key ? { ...g, alias: trimmed, label: trimmed ?? g.default_label } : g
        )
      )
    },
    onSuccess: settle,
    onError: refetch,
  })
  const reorderGroups = useMutation({
    scope: { id: `projects/${projectId}/reorder-groups` },
    mutationFn: (keys: string[]) => papersApi.reorderGroups(projectId, keys),
    onMutate: async (keys) => {
      await queryClient.cancelQueries({ queryKey: groupsKey, exact: true })
      queryClient.setQueryData<PaperGroup[]>(groupsKey, (groups) =>
        groups && keys.flatMap((key) => groups.find((g) => g.key === key) ?? [])
      )
    },
    onSuccess: settle,
    onError: refetch,
  })
  return { nameGroup, reorderGroups }
}
