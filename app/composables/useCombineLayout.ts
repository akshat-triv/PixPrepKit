import {
  tryBuildComposition,
  collageSuggestions,
  type CombineLayoutInput,
} from '~/lib/combineGeometry'

export function useCombineLayout(input: () => CombineLayoutInput | undefined) {
  const built = computed(() => {
    const value = input()
    if (!value || value.images.length < 2) return undefined
    return tryBuildComposition(value)
  })
  const composition = computed(() => (built.value?.ok ? built.value.composition : undefined))
  const error = computed(() => (built.value && !built.value.ok ? built.value.message : ''))
  const suggestions = computed(() => {
    const value = input()
    if (!value || value.layout !== 'collage' || value.images.length < 2) return []
    return collageSuggestions(value)
  })
  return { composition, error, suggestions }
}
