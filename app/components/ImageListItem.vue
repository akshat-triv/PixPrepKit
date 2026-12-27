<script setup lang="ts">
import {
  imageListActionLabel,
  imageListMeta,
  imageListMoveLabel,
  imageListPreviewHint,
  type ImageListItem,
} from '~/lib/image-list'

const props = withDefaults(
  defineProps<{
    item: ImageListItem
    index: number
    total: number
    active?: boolean
    disabled?: boolean
    numbered?: boolean
    reorderable?: boolean
    removable?: boolean
    selectable?: boolean
    showMeta?: boolean
    itemNoun?: string
    nameInLabel?: boolean
    duplicate?: boolean
    occurrence?: number
    dragging?: boolean
    dropBefore?: boolean
  }>(),
  {
    active: false,
    disabled: false,
    numbered: false,
    reorderable: false,
    removable: false,
    selectable: true,
    showMeta: true,
    itemNoun: '',
    nameInLabel: true,
    duplicate: false,
    occurrence: 1,
    dragging: false,
    dropBefore: false,
  },
)

const emit = defineEmits<{
  select: [id: string]
  remove: [id: string]
  move: [payload: { id: string; fromIndex: number; toIndex: number }]
  handleDown: [event: PointerEvent]
  handleMove: [event: PointerEvent]
  handleUp: [event: PointerEvent]
  handleCancel: [event: PointerEvent]
}>()

const solo = computed(() => props.total <= 1)
const showReorder = computed(() => props.reorderable && !solo.value)
const meta = computed(() => (props.showMeta ? imageListMeta(props.item) : ''))
const errorId = computed(() => 'image-list-error-' + props.item.id)
const labelBase = computed(() => ({
  name: props.item.name,
  index: props.index,
  noun: props.itemNoun || undefined,
  nameInLabel: props.nameInLabel,
  duplicate: props.duplicate,
  occurrence: props.occurrence,
}))
const previewHint = computed(() => imageListPreviewHint(labelBase.value))
const removeLabel = computed(() => imageListActionLabel({ verb: 'Remove', ...labelBase.value }))
const reorderLabel = computed(() => imageListActionLabel({ verb: 'Reorder', ...labelBase.value }))
const moveUpLabel = computed(() => imageListMoveLabel({ direction: 'up', ...labelBase.value }))
const moveDownLabel = computed(() => imageListMoveLabel({ direction: 'down', ...labelBase.value }))
const itemDisabled = computed(() => props.disabled || Boolean(props.item.disabled))
const showThumb = computed(() => Boolean(props.item.thumbnailUrl) && !props.item.error)
</script>
<template>
  <div
    class="item image-list-row"
    :class="{
      selected: active,
      dragging,
      'drop-before': dropBefore,
      'is-solo': !showReorder,
      'is-processing': item.status === 'processing',
      'is-error': Boolean(item.error),
    }"
    :aria-current="active ? 'true' : undefined"
    :data-id="item.id"
  >
    <button
      v-if="showReorder"
      type="button"
      class="image-list-drag"
      :disabled="itemDisabled"
      :aria-label="reorderLabel"
      @pointerdown="emit('handleDown', $event)"
      @pointermove="emit('handleMove', $event)"
      @pointerup="emit('handleUp', $event)"
      @pointercancel="emit('handleCancel', $event)"
    >
      <SiteIcon name="grip" />
    </button>
    <component
      :is="selectable ? 'button' : 'div'"
      :type="selectable ? 'button' : undefined"
      class="image-list-select"
      :disabled="selectable ? itemDisabled && !item.error : undefined"
      :aria-pressed="selectable ? active : undefined"
      :aria-describedby="item.error ? errorId : undefined"
      @click="selectable && !itemDisabled ? emit('select', item.id) : undefined"
    >
      <span v-if="numbered" class="image-list-num">{{ index + 1 }}</span>
      <span class="image-list-thumb">
        <img v-if="showThumb" :src="item.thumbnailUrl" alt="">
        <SiteIcon v-else name="file" />
      </span>
      <span class="image-list-copy">
        <span class="image-list-name" :title="item.name">{{ item.name }}</span>
        <span v-if="meta" class="image-list-meta">{{ meta }}</span>
        <slot name="meta" :item="item" :index="index" />
      </span>
      <span v-if="selectable" class="visually-hidden">{{ previewHint }}</span>
    </component>
    <div class="image-list-actions">
      <template v-if="showReorder">
        <button
          type="button"
          class="image-list-icon image-list-move"
          :disabled="itemDisabled || index === 0"
          :aria-label="moveUpLabel"
          title="Move up"
          @click.stop="emit('move', { id: item.id, fromIndex: index, toIndex: index - 1 })"
        >
          <SiteIcon name="up" />
        </button>
        <button
          type="button"
          class="image-list-icon image-list-move"
          :disabled="itemDisabled || index === total - 1"
          :aria-label="moveDownLabel"
          title="Move down"
          @click.stop="emit('move', { id: item.id, fromIndex: index, toIndex: index + 1 })"
        >
          <SiteIcon name="down" />
        </button>
      </template>
      <slot name="actions" :item="item" :index="index" />
      <button
        v-if="removable"
        type="button"
        class="image-list-icon image-list-remove"
        :data-remove="item.id"
        :disabled="disabled"
        :aria-label="removeLabel"
        title="Remove"
        @click.stop="emit('remove', item.id)"
      >
        <SiteIcon name="x" />
      </button>
    </div>
    <div v-if="item.error || item.status === 'processing' || $slots.result || $slots.status" class="image-list-extra">
      <p v-if="item.error" :id="errorId" class="error">{{ item.error }}</p>
      <p v-else-if="item.status === 'processing'" class="image-list-meta" role="status">Processing</p>
      <slot name="status" :item="item" :index="index" />
      <slot name="result" :item="item" :index="index" />
    </div>
  </div>
</template>
