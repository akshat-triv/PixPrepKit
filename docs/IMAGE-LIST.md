# Shared image list

`ImageList`, `ImageListItem` and `ImageListToolbar` present selected images. They do not own files, object URLs, processing, downloads or validation.

## Data

Each entry needs a stable `id`. Do not use filenames or array indexes as keys.

```ts
interface ImageListItem {
  id: string
  name: string
  thumbnailUrl?: string
  width?: number
  height?: number
  size?: number
  sizeLabel?: string
  meta?: string
  error?: string
  status?: 'ready' | 'processing' | 'success' | 'error'
  disabled?: boolean
}
```

Map queue items with `queueItemToListItem`. Keep the original `File` in the tool.

## API

Props: `items`, `activeId`, `disabled`, `numbered`, `reorderable`, `removable`, `selectable`, `showMeta`, `itemNoun`, `nameInLabel`, `liveMessage`.

Events: `select(id)`, `remove(id)`, `move({ id, fromIndex, toIndex })`, `reorder({ id, fromIndex, toIndex })`.

Slots: `before`, `after`, `meta`, `status`, `result`, `actions`. Slot props are `{ item, index }`.

`EditorChrome` already renders `ImageListToolbar` with the file summary, optional queue actions and Start over. Do not add a second toolbar.

The parent revokes thumbnails and preview URLs. The list reuses the supplied `thumbnailUrl` and never creates or revokes object URLs.

## Examples

Selectable batch list:

```vue
<ImageList
  :items="listItems"
  :active-id="selectedId"
  removable
  @select="selectImage"
  @remove="removeImage"
/>
```

Reorderable page list:

```vue
<ImageList
  :items="listItems"
  :active-id="selectedId"
  numbered
  reorderable
  removable
  item-noun="page"
  @select="selectPage"
  @remove="removePage"
  @move="movePage"
  @reorder="reorderPages"
/>
```

Batch results:

```vue
<ImageList :items="listItems" :active-id="selectedId" removable @select="selectImage" @remove="removeImage">
  <template #result="{ item }">
    <CompressionResult :result="results[item.id]" />
  </template>
</ImageList>
```
