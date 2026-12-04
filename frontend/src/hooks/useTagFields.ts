import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fieldsApi } from '../api/fields'
import type { TagField, TagOption } from '../types'

/** `items` in the order of `ids`, renumbered to match. */
function inOrder<T extends { id: number; position: number }>(items: T[], ids: number[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]))
  return ids
    .flatMap((id) => byId.get(id) ?? [])
    .map((item, position) => ({ ...item, position }))
}

/** A field's tag tree with the level under `parentId` (the topics, for null) in the order of `ids`. */
function withLevelInOrder(options: TagOption[], parentId: number | null, ids: number[]): TagOption[] {
  if (parentId === null) return inOrder(options, ids)
  return options.map((option) => ({
    ...option,
    children:
      option.id === parentId
        ? inOrder(option.children, ids)
        : withLevelInOrder(option.children, parentId, ids),
  }))
}

export function useTagFields(projectId: number) {
  return useQuery({ queryKey: ['projects', projectId, 'fields'], queryFn: () => fieldsApi.list(projectId) })
}

export function useFieldMutations(projectId: number) {
  const queryClient = useQueryClient()
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'fields'] })
    queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'papers'] })
    queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'dashboard'] })
    // Fields and tags are half the review plan: describing one fills an item,
    // and adding one adds an item to fill. Both move the counts the plan page
    // and the project list badge are drawn from.
    queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'plan'] })
    // `exact` so this hits only the project list, not every key beneath it.
    queryClient.invalidateQueries({ queryKey: ['projects'], exact: true })
  }

  const addField = useMutation({
    mutationFn: (name: string) => fieldsApi.create(projectId, name),
    onSuccess: invalidate,
  })
  const renameField = useMutation({
    mutationFn: ({ fieldId, name }: { fieldId: number; name: string }) =>
      fieldsApi.rename(projectId, fieldId, name),
    onSuccess: invalidate,
  })
  const describeField = useMutation({
    mutationFn: ({ fieldId, description }: { fieldId: number; description: string }) =>
      fieldsApi.describe(projectId, fieldId, description),
    onSuccess: invalidate,
  })
  const deleteField = useMutation({
    mutationFn: (fieldId: number) => fieldsApi.remove(projectId, fieldId),
    onSuccess: invalidate,
  })
  const addOption = useMutation({
    mutationFn: ({
      fieldId,
      value,
      parentOptionId,
      weight,
    }: {
      fieldId: number
      value: string
      parentOptionId?: number
      weight?: number
    }) => fieldsApi.addOption(projectId, fieldId, value, parentOptionId, weight),
    onSuccess: invalidate,
  })
  const updateOption = useMutation({
    mutationFn: ({
      fieldId,
      optionId,
      value,
      weight,
      description,
    }: {
      fieldId: number
      optionId: number
      value?: string
      weight?: number
      description?: string
    }) => fieldsApi.updateOption(projectId, fieldId, optionId, { value, weight, description }),
    onSuccess: invalidate,
  })
  const deleteOption = useMutation({
    mutationFn: ({ fieldId, optionId }: { fieldId: number; optionId: number }) =>
      fieldsApi.removeOption(projectId, fieldId, optionId),
    onSuccess: invalidate,
  })

  // Not shown ahead of the server like reordering is: a move can be refused
  // (a tag of the same name already there), and the tree it makes is the
  // server's to build. Refreshes everything a tag's place shows up in.
  const moveOption = useMutation({
    mutationFn: ({
      fieldId,
      optionId,
      parentOptionId,
    }: {
      fieldId: number
      optionId: number
      parentOptionId: number | null
    }) => fieldsApi.moveOption(projectId, fieldId, optionId, parentOptionId),
    onSuccess: invalidate,
  })

  // Reordering is shown at once: the cached fields take the new order before
  // the request goes out, so a dropped field or tag stays where it was put
  // rather than jumping back for the length of a round trip. Settling then
  // refetches what the server holds, which puts the old order back if the
  // request failed. One scope runs them in turn, so two quick moves are saved
  // in the order they were made.
  const fieldsKey = ['projects', projectId, 'fields']
  const afterReorder = () => {
    queryClient.invalidateQueries({ queryKey: fieldsKey, exact: true })
    // The plan lists fields and tags in the same order.
    queryClient.invalidateQueries({ queryKey: ['projects', projectId, 'plan'], exact: true })
  }
  const reorderFields = useMutation({
    scope: { id: `projects/${projectId}/reorder` },
    mutationFn: (fieldIds: number[]) => fieldsApi.reorderFields(projectId, fieldIds),
    onMutate: async (fieldIds) => {
      await queryClient.cancelQueries({ queryKey: fieldsKey, exact: true })
      queryClient.setQueryData<TagField[]>(fieldsKey, (fields) => fields && inOrder(fields, fieldIds))
    },
    onSettled: afterReorder,
  })
  const reorderOptions = useMutation({
    scope: { id: `projects/${projectId}/reorder` },
    mutationFn: ({
      fieldId,
      parentOptionId,
      optionIds,
    }: {
      fieldId: number
      parentOptionId: number | null
      optionIds: number[]
    }) => fieldsApi.reorderOptions(projectId, fieldId, parentOptionId, optionIds),
    onMutate: async ({ fieldId, parentOptionId, optionIds }) => {
      await queryClient.cancelQueries({ queryKey: fieldsKey, exact: true })
      queryClient.setQueryData<TagField[]>(fieldsKey, (fields) =>
        fields?.map((field) =>
          field.id === fieldId
            ? { ...field, options: withLevelInOrder(field.options, parentOptionId, optionIds) }
            : field
        )
      )
    },
    onSettled: afterReorder,
  })

  return {
    addField,
    renameField,
    describeField,
    deleteField,
    addOption,
    updateOption,
    deleteOption,
    moveOption,
    reorderFields,
    reorderOptions,
  }
}
