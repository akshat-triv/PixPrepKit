<script setup lang="ts">
import { duplicateNameInfo, type ImageListItem, type ImageListMove } from '~/lib/image-list'

const props = withDefaults(
  defineProps<{
    items: ImageListItem[]
    activeId?: string
    disabled?: boolean
    numbered?: boolean
    reorderable?: boolean
    removable?: boolean
    selectable?: boolean
    showMeta?: boolean
    itemNoun?: string
    nameInLabel?: boolean
    scrollActive?: boolean
    liveMessage?: string
  }>(),
  {
    activeId: '',
    disabled: false,
    numbered: false,
    reorderable: false,
    removable: false,
    selectable: true,
    showMeta: true,
    itemNoun: '',
    nameInLabel: true,
    scrollActive: true,
    liveMessage: '',
  },
)

const emit = defineEmits<{
  select: [id: string]
  remove: [id: string]
  move: [payload: ImageListMove]
  reorder: [payload: ImageListMove]
}>()

const names = computed(() => props.items.map((item) => item.name))
const {
  root,
  dragId,
  dragFrom,
  insertIndex,
  dragMoved,
  onHandleDown,
  onHandleMove,
  onHandleUp,
  onHandleCancel,
} = useImageListReorder({
  enabled: () => props.reorderable && !props.disabled && props.items.length > 1,
  onReorder: (from, to) => {
    const item = props.items[from]
    if (!item || from === to) return
    emit('reorder', { id: item.id, fromIndex: from, toIndex: to })
  },
})

function nameState(index: number) {
  return duplicateNameInfo(names.value, index)
}

function onMove(payload: ImageListMove) {
  if (props.disabled) return
  if (payload.toIndex < 0 || payload.toIndex >= props.items.length) return
  emit('move', payload)
}

watch(
  () => props.activeId,
  async (id) => {
    if (!id || !props.scrollActive) return
    await nextTick()
    root.value?.querySelector<HTMLElement>('.image-list-row.selected')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    })
  },
)
</script>
<template>
  <div ref="root" class="image-list">
    <p v-if="liveMessage" class="visually-hidden" aria-live="polite">{{ liveMessage }}</p>
    <slot name="before" />
    <ImageListItem
      v-for="(item, index) in items"
      :key="item.id"
      :item="item"
      :index="index"
      :total="items.length"
      :active="Boolean(activeId) && item.id === activeId"
      :disabled="disabled"
      :numbered="numbered"
      :reorderable="reorderable"
      :removable="removable"
      :selectable="selectable"
      :show-meta="showMeta"
      :item-noun="itemNoun"
      :name-in-label="nameInLabel"
      :duplicate="nameState(index).duplicate"
      :occurrence="nameState(index).occurrence"
      :dragging="item.id === dragId"
      :drop-before="dragMoved && insertIndex === index && dragFrom !== index"
      @select="emit('select', $event)"
      @remove="emit('remove', $event)"
      @move="onMove"
      @handle-down="onHandleDown($event, item.id, index)"
      @handle-move="onHandleMove"
      @handle-up="onHandleUp"
      @handle-cancel="onHandleCancel"
    >
      <template v-if="$slots.meta" #meta="slotProps">
        <slot name="meta" v-bind="slotProps" />
      </template>
      <template v-if="$slots.status" #status="slotProps">
        <slot name="status" v-bind="slotProps" />
      </template>
      <template v-if="$slots.result" #result="slotProps">
        <slot name="result" v-bind="slotProps" />
      </template>
      <template v-if="$slots.actions" #actions="slotProps">
        <slot name="actions" v-bind="slotProps" />
      </template>
    </ImageListItem>
    <slot name="after" />
  </div>
</template>
